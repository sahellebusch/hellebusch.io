import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, sql, type InferSelectModel } from "drizzle-orm";
import {
  workoutExercises,
  workoutRoutineExercises,
  workoutRoutineGroups,
  workoutRoutines,
} from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { WorkoutRoutineAggregate } from "../../domain/aggregates/workout-routine.aggregate";
import { StaleWorkoutRevisionError } from "../../domain/errors/workout.error";
import {
  type FindManyWorkoutRoutineOptions,
  type FindOneWorkoutRoutineOptions,
  WorkoutRoutineRepositoryPort,
} from "../../domain/ports/workout-routine-repository.port";
import type {
  DomainEffortKind,
  DomainGroupKind,
  DomainLoadUnit,
} from "../../domain/types/workout.types";
import { WorkoutDb, type WorkoutExecutor } from "./workout-db";

type RoutineRow = InferSelectModel<typeof workoutRoutines>;
type RoutineGroupRow = InferSelectModel<typeof workoutRoutineGroups>;
type RoutineExerciseRow = InferSelectModel<typeof workoutRoutineExercises>;
type ExerciseRow = InferSelectModel<typeof workoutExercises>;

@Injectable()
export class DrizzleWorkoutRoutineAdapter extends WorkoutRoutineRepositoryPort {
  private connection: WorkoutDb;

  constructor(@Inject(DrizzleDatabase) database: DrizzleDatabase) {
    super();
    this.connection = new WorkoutDb(database);
  }

  using(executor: WorkoutExecutor): DrizzleWorkoutRoutineAdapter {
    const bound = new DrizzleWorkoutRoutineAdapter(this.connection.database);
    bound.connection = this.connection.using(executor);
    return bound;
  }

  private get db() {
    return this.connection.db;
  }

  async findOne({
    where,
  }: FindOneWorkoutRoutineOptions): Promise<WorkoutRoutineAggregate | null> {
    const [row] = await this.db
      .select()
      .from(workoutRoutines)
      .where(
        and(
          eq(workoutRoutines.seat, where.seat),
          where.id
            ? eq(workoutRoutines.id, where.id)
            : eq(workoutRoutines.nameKey, where.nameKey ?? ""),
        ),
      )
      .limit(1);
    return row ? this.load(row.seat, row.id) : null;
  }

  async findMany({
    where,
  }: FindManyWorkoutRoutineOptions): Promise<WorkoutRoutineAggregate[]> {
    const rows = await this.db
      .select()
      .from(workoutRoutines)
      .where(eq(workoutRoutines.seat, where.seat))
      .orderBy(asc(workoutRoutines.seq));
    const routines = await Promise.all(
      rows.map((row) => this.load(row.seat, row.id)),
    );
    return routines.filter((row) => row !== null);
  }

  async save(
    aggregate: WorkoutRoutineAggregate,
    expectedRevision: number,
  ): Promise<number> {
    const record = this.toRecord(aggregate);
    if (expectedRevision === 0) {
      await this.db.insert(workoutRoutines).values({
        ...record.routine,
        revision: 1,
      });
    } else {
      const updated = await this.db
        .update(workoutRoutines)
        .set({
          name: record.routine.name,
          nameKey: record.routine.nameKey,
          daysPerWeek: record.routine.daysPerWeek,
          revision: sql`${workoutRoutines.revision} + 1`,
        })
        .where(
          and(
            eq(workoutRoutines.id, record.routine.id),
            eq(workoutRoutines.seat, record.routine.seat),
            eq(workoutRoutines.revision, expectedRevision),
          ),
        )
        .returning({ revision: workoutRoutines.revision });
      if (updated.length !== 1) throw new StaleWorkoutRevisionError();
      await this.db
        .delete(workoutRoutineExercises)
        .where(eq(workoutRoutineExercises.routineId, aggregate.id));
      await this.db
        .delete(workoutRoutineGroups)
        .where(eq(workoutRoutineGroups.routineId, aggregate.id));
    }
    for (const group of record.groups) {
      await this.db.insert(workoutRoutineGroups).values({
        ...group,
        revision: 1,
      });
    }
    for (const exercise of record.exercises) {
      await this.db.insert(workoutRoutineExercises).values({
        ...exercise,
        revision: 1,
      });
    }
    return expectedRevision === 0 ? 1 : expectedRevision + 1;
  }

  private async load(
    seat: number,
    id: string,
  ): Promise<WorkoutRoutineAggregate | null> {
    const [row] = await this.db
      .select()
      .from(workoutRoutines)
      .where(and(eq(workoutRoutines.seat, seat), eq(workoutRoutines.id, id)))
      .limit(1);
    if (!row) return null;
    const groups = await this.db
      .select()
      .from(workoutRoutineGroups)
      .where(eq(workoutRoutineGroups.routineId, id))
      .orderBy(asc(workoutRoutineGroups.sortOrder));
    const joins = await this.db
      .select()
      .from(workoutRoutineExercises)
      .where(eq(workoutRoutineExercises.routineId, id))
      .orderBy(asc(workoutRoutineExercises.sortOrder));
    const exerciseIds = [...new Set(joins.map((join) => join.exerciseId))];
    const exercises =
      exerciseIds.length === 0
        ? []
        : await this.db
            .select()
            .from(workoutExercises)
            .where(inArray(workoutExercises.id, exerciseIds));
    return this.toDomain({ row, groups, joins, exercises });
  }

  private toDomain(record: {
    row: RoutineRow;
    groups: RoutineGroupRow[];
    joins: RoutineExerciseRow[];
    exercises: ExerciseRow[];
  }): WorkoutRoutineAggregate {
    const names = new Map(record.exercises.map((item) => [item.id, item]));
    return WorkoutRoutineAggregate.create({
      seat: record.row.seat,
      revision: record.row.revision,
      routine: {
        id: record.row.id,
        name: record.row.name,
        daysPerWeek: record.row.daysPerWeek,
        groups: record.groups.map((group) => ({
          id: group.id,
          kind: group.kind as DomainGroupKind,
          sortOrder: group.sortOrder,
          exercises: record.joins
            .filter((join) => join.groupId === group.id)
            .map((join) => ({
              id: join.id,
              exerciseId: join.exerciseId,
              name: names.get(join.exerciseId)?.name ?? "Exercise",
              sortOrder: join.sortOrder,
              plannedWarmupSets: join.plannedWarmupSets,
              plannedSets: join.plannedSets,
              plannedReps: join.plannedReps,
              plannedHoldSeconds: join.plannedHoldSeconds,
              plannedLoad: join.plannedLoad,
              loadUnit: join.loadUnit as DomainLoadUnit,
              restSeconds: names.get(join.exerciseId)?.restSeconds ?? null,
              effortKind: join.effortKind as DomainEffortKind,
              untilFailure: join.untilFailure,
            })),
        })),
      },
    });
  }

  private toRecord(aggregate: WorkoutRoutineAggregate) {
    return {
      routine: {
        id: aggregate.id,
        seat: aggregate.seat,
        name: aggregate.name,
        nameKey: aggregate.nameKey,
        daysPerWeek: aggregate.daysPerWeek,
      },
      groups: aggregate.groups.map((group) => ({
        id: group.id,
        seat: aggregate.seat,
        routineId: aggregate.id,
        sortOrder: group.sortOrder,
        kind: group.kind,
      })),
      exercises: aggregate.groups.flatMap((group) =>
        group.exercises.map((exercise) => ({
          id: exercise.id,
          seat: aggregate.seat,
          routineId: aggregate.id,
          groupId: group.id,
          exerciseId: exercise.exerciseId,
          sortOrder: exercise.sortOrder,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          plannedLoad: exercise.plannedLoad,
          loadUnit: exercise.loadUnit,
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
        })),
      ),
    };
  }
}
