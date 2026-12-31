import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  lte,
  sql,
  type InferSelectModel,
} from "drizzle-orm";
import {
  workoutExercises,
  workoutSessionExercises,
  workoutSessionGroups,
  workoutSessions,
  workoutSetLogs,
} from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { WorkoutSessionAggregate } from "../../domain/aggregates/workout-session.aggregate";
import { StaleWorkoutRevisionError } from "../../domain/errors/workout.error";
import {
  type FindManyWorkoutSessionOptions,
  type FindOneWorkoutSessionOptions,
  WorkoutSessionRepositoryPort,
} from "../../domain/ports/workout-session-repository.port";
import type {
  DomainEffortKind,
  DomainGroupKind,
  DomainLoadUnit,
  DomainSessionStatus,
  DomainSource,
} from "../../domain/types/workout.types";
import { WorkoutDb, type WorkoutExecutor } from "./workout-db";

type SessionRow = InferSelectModel<typeof workoutSessions>;
type SessionGroupRow = InferSelectModel<typeof workoutSessionGroups>;
type SessionExerciseRow = InferSelectModel<typeof workoutSessionExercises>;
type SetLogRow = InferSelectModel<typeof workoutSetLogs>;
type ExerciseRow = InferSelectModel<typeof workoutExercises>;

@Injectable()
export class DrizzleWorkoutSessionAdapter extends WorkoutSessionRepositoryPort {
  private connection: WorkoutDb;

  constructor(@Inject(DrizzleDatabase) database: DrizzleDatabase) {
    super();
    this.connection = new WorkoutDb(database);
  }

  using(executor: WorkoutExecutor): DrizzleWorkoutSessionAdapter {
    const bound = new DrizzleWorkoutSessionAdapter(this.connection.database);
    bound.connection = this.connection.using(executor);
    return bound;
  }

  private get db() {
    return this.connection.db;
  }

  async findOne({
    where,
  }: FindOneWorkoutSessionOptions): Promise<WorkoutSessionAggregate | null> {
    const [row] = await this.db
      .select()
      .from(workoutSessions)
      .where(
        and(
          eq(workoutSessions.seat, where.seat),
          eq(workoutSessions.id, where.id),
        ),
      )
      .limit(1);
    return row ? this.hydrate(row) : null;
  }

  async findMany({
    where,
  }: FindManyWorkoutSessionOptions): Promise<WorkoutSessionAggregate[]> {
    const conditions = [eq(workoutSessions.seat, where.seat)];
    if (where.routineId) {
      conditions.push(eq(workoutSessions.routineId, where.routineId));
    }
    if (where.performedOn) {
      conditions.push(eq(workoutSessions.performedOn, where.performedOn));
    }
    if (where.status) {
      conditions.push(eq(workoutSessions.status, where.status));
    }
    if (where.from)
      conditions.push(gte(workoutSessions.performedOn, where.from));
    if (where.to) conditions.push(lte(workoutSessions.performedOn, where.to));
    const rows = await this.db
      .select()
      .from(workoutSessions)
      .where(and(...conditions))
      .orderBy(asc(workoutSessions.seq));
    return Promise.all(rows.map((row) => this.hydrate(row)));
  }

  async save(
    aggregate: WorkoutSessionAggregate,
    expectedRevision: number,
  ): Promise<number> {
    const record = this.toRecord(aggregate);
    if (expectedRevision === 0) {
      await this.db.insert(workoutSessions).values({
        ...record.session,
        revision: 1,
      });
      await this.insertGroups(record);
      await this.syncLogs(aggregate);
      return 1;
    }
    const updated = await this.db
      .update(workoutSessions)
      .set({
        status: record.session.status,
        startedAt: record.session.startedAt,
        finalizedAt: record.session.finalizedAt,
        suggestionId: record.session.suggestionId,
        revision: sql`${workoutSessions.revision} + 1`,
      })
      .where(
        and(
          eq(workoutSessions.id, record.session.id),
          eq(workoutSessions.seat, record.session.seat),
          eq(workoutSessions.revision, expectedRevision),
        ),
      )
      .returning({ revision: workoutSessions.revision });
    if (updated.length !== 1) throw new StaleWorkoutRevisionError();
    await this.replaceGroupsIfNeeded(aggregate, record);
    await this.syncLogs(aggregate);
    return updated[0].revision;
  }

  private async replaceGroupsIfNeeded(
    aggregate: WorkoutSessionAggregate,
    record: ReturnType<DrizzleWorkoutSessionAdapter["toRecord"]>,
  ) {
    if (aggregate.groups.length === 0) return;
    const oldGroups = await this.db
      .select()
      .from(workoutSessionGroups)
      .where(eq(workoutSessionGroups.sessionId, aggregate.id));
    const oldIds = new Set(oldGroups.map((group) => group.id));
    const sameGroups =
      aggregate.groups.length === oldGroups.length &&
      aggregate.groups.every((group) => oldIds.has(group.id));
    if (sameGroups) return;
    for (const group of oldGroups) {
      await this.db
        .update(workoutSessionGroups)
        .set({ sortOrder: group.sortOrder + 1000 })
        .where(eq(workoutSessionGroups.id, group.id));
    }
    await this.insertGroups(record);
    for (const log of aggregate.logs) {
      await this.db
        .update(workoutSetLogs)
        .set({ groupId: log.groupId })
        .where(eq(workoutSetLogs.id, log.id));
    }
    await this.db.delete(workoutSessionExercises).where(
      and(
        eq(workoutSessionExercises.sessionId, aggregate.id),
        inArray(
          workoutSessionExercises.groupId,
          oldGroups.map((group) => group.id),
        ),
      ),
    );
    if (oldGroups.length > 0) {
      await this.db.delete(workoutSessionGroups).where(
        inArray(
          workoutSessionGroups.id,
          oldGroups.map((group) => group.id),
        ),
      );
    }
  }

  private async insertGroups(
    record: ReturnType<DrizzleWorkoutSessionAdapter["toRecord"]>,
  ) {
    for (const group of record.groups) {
      await this.db.insert(workoutSessionGroups).values({
        ...group,
        revision: 1,
      });
    }
    for (const exercise of record.exercises) {
      await this.db.insert(workoutSessionExercises).values({
        ...exercise,
        revision: 1,
      });
    }
  }

  private async syncLogs(aggregate: WorkoutSessionAggregate) {
    const existing = await this.db
      .select({ id: workoutSetLogs.id })
      .from(workoutSetLogs)
      .where(eq(workoutSetLogs.sessionId, aggregate.id));
    const existingIds = new Set(existing.map((row) => row.id));
    for (const log of aggregate.snapshot().logs) {
      if (!existingIds.has(log.id)) {
        await this.db.insert(workoutSetLogs).values({
          id: log.id,
          seat: log.seat,
          sessionId: log.sessionId,
          groupId: log.groupId,
          exerciseId: log.exerciseId,
          setIndex: log.setIndex,
          setKind: log.setKind,
          reps: log.reps,
          holdSeconds: log.holdSeconds,
          load: log.load,
          loadUnit: log.loadUnit,
          note: log.note,
          loggedAt: log.loggedAt,
          correctsLogId: log.correctsLogId,
          voidedAt: log.voidedAt,
        });
        continue;
      }
      await this.db
        .update(workoutSetLogs)
        .set({
          groupId: log.groupId,
          setIndex: log.setIndex,
          setKind: log.setKind,
          reps: log.reps,
          holdSeconds: log.holdSeconds,
          load: log.load,
          loadUnit: log.loadUnit,
          note: log.note,
          voidedAt: log.voidedAt,
        })
        .where(eq(workoutSetLogs.id, log.id));
    }
  }

  private async hydrate(row: SessionRow): Promise<WorkoutSessionAggregate> {
    const groups = await this.db
      .select()
      .from(workoutSessionGroups)
      .where(eq(workoutSessionGroups.sessionId, row.id))
      .orderBy(asc(workoutSessionGroups.sortOrder));
    const joins = await this.db
      .select()
      .from(workoutSessionExercises)
      .where(eq(workoutSessionExercises.sessionId, row.id))
      .orderBy(asc(workoutSessionExercises.sortOrder));
    const logs = await this.db
      .select()
      .from(workoutSetLogs)
      .where(eq(workoutSetLogs.sessionId, row.id))
      .orderBy(asc(workoutSetLogs.seq));
    const exerciseIds = [
      ...new Set([
        ...joins.map((join) => join.exerciseId),
        ...logs.map((log) => log.exerciseId),
      ]),
    ];
    const exercises =
      exerciseIds.length === 0
        ? []
        : await this.db
            .select()
            .from(workoutExercises)
            .where(inArray(workoutExercises.id, exerciseIds));
    return this.toDomain({ row, groups, joins, logs, exercises });
  }

  private toDomain(record: {
    row: SessionRow;
    groups: SessionGroupRow[];
    joins: SessionExerciseRow[];
    logs: SetLogRow[];
    exercises: ExerciseRow[];
  }): WorkoutSessionAggregate {
    const names = new Map(record.exercises.map((item) => [item.id, item.name]));
    return WorkoutSessionAggregate.create({
      seat: record.row.seat,
      revision: record.row.revision,
      session: {
        id: record.row.id,
        routineId: record.row.routineId,
        routineName: record.row.routineName,
        performedOn: record.row.performedOn,
        status: record.row.status as DomainSessionStatus,
        startedAt: record.row.startedAt,
        finalizedAt: record.row.finalizedAt,
        suggestionId: record.row.suggestionId,
        groups: record.groups.map((group) => ({
          id: group.id,
          kind: group.kind as DomainGroupKind,
          sortOrder: group.sortOrder,
          source: group.source as DomainSource,
          exercises: record.joins
            .filter((join) => join.groupId === group.id)
            .map((join) => ({
              id: join.id,
              exerciseId: join.exerciseId,
              name: names.get(join.exerciseId) ?? "Exercise",
              sortOrder: join.sortOrder,
              plannedWarmupSets: join.plannedWarmupSets,
              plannedSets: join.plannedSets,
              plannedReps: join.plannedReps,
              plannedHoldSeconds: join.plannedHoldSeconds,
              plannedLoad: join.plannedLoad,
              loadUnit: join.loadUnit as DomainLoadUnit,
              restSeconds: join.restSeconds,
              effortKind: join.effortKind as DomainEffortKind,
              untilFailure: join.untilFailure,
              source: join.source as DomainSource,
            })),
        })),
        logs: record.logs.map((log) => ({
          id: log.id,
          groupId: log.groupId,
          exerciseId: log.exerciseId,
          setIndex: log.setIndex,
          setKind: log.setKind,
          reps: log.reps,
          holdSeconds: log.holdSeconds,
          load: log.load,
          loadUnit: log.loadUnit,
          note: log.note,
          loggedAt: log.loggedAt,
          voidedAt: log.voidedAt,
        })),
      },
    });
  }

  private toRecord(aggregate: WorkoutSessionAggregate) {
    return {
      session: {
        id: aggregate.id,
        seat: aggregate.seat,
        routineId: aggregate.routineId,
        routineName: aggregate.routineName,
        performedOn: aggregate.performedOn,
        status: aggregate.status,
        startedAt: aggregate.startedAt,
        finalizedAt: aggregate.finalizedAt,
        suggestionId: aggregate.suggestionId,
      },
      groups: aggregate.groups.map((group) => ({
        id: group.id,
        seat: aggregate.seat,
        sessionId: aggregate.id,
        sortOrder: group.sortOrder,
        kind: group.kind,
        source: group.source,
      })),
      exercises: aggregate.groups.flatMap((group) =>
        group.exercises.map((exercise) => ({
          id: exercise.id,
          seat: aggregate.seat,
          sessionId: aggregate.id,
          groupId: group.id,
          exerciseId: exercise.exerciseId,
          sortOrder: exercise.sortOrder,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          plannedLoad: exercise.plannedLoad,
          loadUnit: exercise.loadUnit,
          restSeconds: exercise.restSeconds,
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
          source: exercise.source,
        })),
      ),
    };
  }
}
