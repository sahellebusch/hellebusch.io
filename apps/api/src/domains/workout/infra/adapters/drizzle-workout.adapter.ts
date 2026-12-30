import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  sql,
  type InferSelectModel,
} from "drizzle-orm";
import {
  workoutActivityLogs,
  workoutExercises,
  workoutHistory,
  workoutPersonalRecords,
  workoutPreferences,
  workoutProgressionSuggestions,
  workoutRoutineExercises,
  workoutRoutineGroups,
  workoutRoutines,
  workoutSessionExercises,
  workoutSessionGroups,
  workoutSessions,
  workoutSetLogs,
} from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { WorkoutActivityEntity } from "../../domain/entities/workout-activity.entity";
import { WorkoutExerciseEntity } from "../../domain/entities/workout-exercise.entity";
import { WorkoutHistoryEntity } from "../../domain/entities/workout-history.entity";
import { WorkoutPersonalRecordEntity } from "../../domain/entities/workout-personal-record.entity";
import { WorkoutPreferencesEntity } from "../../domain/entities/workout-preferences.entity";
import { WorkoutRoutineEntity } from "../../domain/entities/workout-routine.entity";
import { WorkoutSessionEntity } from "../../domain/entities/workout-session.entity";
import { WorkoutSetLogEntity } from "../../domain/entities/workout-set-log.entity";
import { WorkoutSuggestionEntity } from "../../domain/entities/workout-suggestion.entity";
import {
  StaleWorkoutRevisionError,
  WorkoutNotFoundError,
} from "../../domain/errors/workout.error";
import {
  type DeleteWorkoutOptions,
  type FindManyWorkoutOptions,
  type FindOneWorkoutOptions,
  type WorkoutListed,
  type WorkoutLoaded,
  WorkoutRepositoryPort,
  type WorkoutSaveCommand,
} from "../../domain/ports/workout-repository.port";
import {
  DEFAULT_REST_SECONDS,
  type DomainEffortKind,
  type DomainGroupKind,
  type DomainLoadUnit,
  type DomainSessionStatus,
  type DomainSource,
  type WorkoutActivityRecord,
  type WorkoutHistoryPage,
  type WorkoutHistoryRecord,
  type WorkoutPersonalRecord,
  type WorkoutPreferencesRecord,
  type WorkoutRoutineRecord,
  type WorkoutSessionRecord,
  type WorkoutSetLogRecord,
  type WorkoutSuggestionRecord,
} from "../../domain/types/workout.types";

type ExerciseRow = InferSelectModel<typeof workoutExercises>;
type SessionRow = InferSelectModel<typeof workoutSessions>;

@Injectable()
export class DrizzleWorkoutAdapter extends WorkoutRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOneWorkoutOptions): Promise<WorkoutLoaded | null> {
    if (where.preferences) {
      return this.loadPreferences(where.preferences.seat);
    }
    if (where.exercise) {
      const rows = await this.database.db
        .select()
        .from(workoutExercises)
        .where(
          and(
            eq(workoutExercises.seat, where.exercise.seat),
            eq(workoutExercises.id, where.exercise.id),
          ),
        )
        .limit(1);
      return rows[0] ? this.toDomain(rows[0]) : null;
    }
    if (where.exerciseName) {
      const rows = await this.database.db
        .select()
        .from(workoutExercises)
        .where(
          and(
            eq(workoutExercises.seat, where.exerciseName.seat),
            eq(workoutExercises.nameKey, where.exerciseName.nameKey),
          ),
        )
        .limit(1);
      return rows[0] ? this.toDomain(rows[0]) : null;
    }
    if (where.routine) {
      return this.loadRoutine(where.routine.seat, where.routine.id);
    }
    if (where.routineName) {
      const [row] = await this.database.db
        .select()
        .from(workoutRoutines)
        .where(
          and(
            eq(workoutRoutines.seat, where.routineName.seat),
            eq(workoutRoutines.nameKey, where.routineName.nameKey),
          ),
        )
        .limit(1);
      return row ? this.loadRoutine(row.seat, row.id) : null;
    }
    if (where.session) {
      return this.loadSession(where.session.seat, where.session.id);
    }
    if (where.suggestion) {
      const [row] = await this.database.db
        .select()
        .from(workoutProgressionSuggestions)
        .where(
          and(
            eq(workoutProgressionSuggestions.seat, where.suggestion.seat),
            eq(workoutProgressionSuggestions.id, where.suggestion.id),
          ),
        )
        .limit(1);
      return row ? this.toDomain(row) : null;
    }
    if (!where.setLog) return null;
    const [row] = await this.database.db
      .select()
      .from(workoutSetLogs)
      .where(
        and(
          eq(workoutSetLogs.seat, where.setLog.seat),
          eq(workoutSetLogs.id, where.setLog.id),
        ),
      )
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  async findMany({ where }: FindManyWorkoutOptions): Promise<WorkoutListed> {
    switch (where.collection) {
      case "exercise": {
        const conditions = [eq(workoutExercises.seat, where.seat)];
        if (where.query) {
          conditions.push(ilike(workoutExercises.name, `%${where.query}%`));
        }
        const rows = await this.database.db
          .select()
          .from(workoutExercises)
          .where(and(...conditions))
          .orderBy(asc(workoutExercises.seq));
        return rows.map((row) => this.toDomain(row));
      }
      case "routine": {
        const rows = await this.database.db
          .select()
          .from(workoutRoutines)
          .where(eq(workoutRoutines.seat, where.seat))
          .orderBy(asc(workoutRoutines.seq));
        const routines = await Promise.all(
          rows.map((row) => this.loadRoutine(row.seat, row.id)),
        );
        return routines.filter((row) => row !== null);
      }
      case "session": {
        const conditions = [eq(workoutSessions.seat, where.seat)];
        if (where.routineId) {
          conditions.push(eq(workoutSessions.routineId, where.routineId));
        }
        if (where.performedOn)
          conditions.push(eq(workoutSessions.performedOn, where.performedOn));
        if (where.status) {
          conditions.push(eq(workoutSessions.status, where.status));
        }
        if (where.from)
          conditions.push(gte(workoutSessions.performedOn, where.from));
        if (where.to)
          conditions.push(lte(workoutSessions.performedOn, where.to));
        const rows = await this.database.db
          .select()
          .from(workoutSessions)
          .where(and(...conditions))
          .orderBy(asc(workoutSessions.seq));
        const sessions = await Promise.all(
          rows.map((row) => this.loadSession(row.seat, row.id)),
        );
        return sessions.filter((row) => row !== null);
      }
      case "activity": {
        const conditions = [eq(workoutActivityLogs.seat, where.seat)];
        if (where.from) {
          conditions.push(gte(workoutActivityLogs.performedOn, where.from));
        }
        if (where.to) {
          conditions.push(lte(workoutActivityLogs.performedOn, where.to));
        }
        const rows = await this.database.db
          .select()
          .from(workoutActivityLogs)
          .where(and(...conditions))
          .orderBy(asc(workoutActivityLogs.seq));
        return rows.map((row) => this.toDomain(row));
      }
      case "activityName": {
        const rows = await this.database.db
          .select({ name: workoutActivityLogs.name })
          .from(workoutActivityLogs)
          .where(eq(workoutActivityLogs.seat, where.seat))
          .orderBy(desc(workoutActivityLogs.seq));
        return [...new Set(rows.map((row) => row.name))];
      }
      case "record": {
        const conditions = [eq(workoutPersonalRecords.seat, where.seat)];
        if (where.kind) {
          conditions.push(eq(workoutPersonalRecords.kind, where.kind));
        }
        if (where.exerciseId) {
          conditions.push(
            eq(workoutPersonalRecords.exerciseId, where.exerciseId),
          );
        }
        if (where.sessionId) {
          conditions.push(
            eq(workoutPersonalRecords.sessionId, where.sessionId),
          );
        }
        const rows = await this.database.db
          .select()
          .from(workoutPersonalRecords)
          .where(and(...conditions));
        return rows.map((row) => this.toDomain(row));
      }
      case "history": {
        const limit = where.limit ?? 50;
        const conditions = [eq(workoutHistory.seat, where.seat)];
        if (where.cursor) {
          conditions.push(sql`${workoutHistory.seq} < ${Number(where.cursor)}`);
        }
        const rows = await this.database.db
          .select()
          .from(workoutHistory)
          .where(and(...conditions))
          .orderBy(desc(workoutHistory.seq))
          .limit(limit + 1);
        const items = rows.slice(0, limit).map((row) => this.toDomain(row));
        return {
          items,
          ...(rows.length > limit
            ? { nextCursor: String(rows[limit - 1]?.seq ?? "") }
            : {}),
        } satisfies WorkoutHistoryPage;
      }
      default:
        return [];
    }
  }

  async save(command: WorkoutSaveCommand): Promise<void> {
    switch (command.kind) {
      case "preferences":
        await this.savePreferences(
          this.toRecord(
            WorkoutPreferencesEntity.create({
              seat: command.record.seat,
              revision: command.record.revision,
              defaultRestSeconds: command.record.defaultRestSeconds,
            }),
          ),
          command.expectedRevision,
        );
        return;
      case "exercise":
        await this.saveExercise(command);
        return;
      case "routine":
        await this.saveRoutine(command);
        return;
      case "suggestion":
        await this.database.db.transaction(async (tx) => {
          await tx.insert(workoutProgressionSuggestions).values(
            this.toRecord(
              WorkoutSuggestionEntity.create({
                seat: command.record.seat,
                suggestion: {
                  id: command.record.id,
                  routineId: command.record.routineId,
                  sessionId: command.record.sessionId,
                  historySummary: command.record.historySummary,
                  suggestedExercises: command.record.suggestedExercises,
                  status: command.record.status,
                  createdAt: command.record.createdAt,
                  expiresAt: command.record.expiresAt,
                },
              }),
            ),
          );
          if (command.history) {
            await tx
              .insert(workoutHistory)
              .values(this.toRecord(this.historyEntity(command.history)));
          }
        });
        return;
      case "session":
        await this.saveSession(command);
        return;
      case "setLog":
        await this.database.db.transaction(async (tx) => {
          await tx.insert(workoutSetLogs).values(
            this.toRecord(
              WorkoutSetLogEntity.create({
                seat: command.record.seat,
                log: {
                  id: command.record.id,
                  sessionId: command.record.sessionId,
                  groupId: command.record.groupId,
                  exerciseId: command.record.exerciseId,
                  setIndex: command.record.setIndex,
                  setKind: command.record.setKind,
                  reps: command.record.reps,
                  holdSeconds: command.record.holdSeconds,
                  load: command.record.load,
                  loadUnit: command.record.loadUnit,
                  note: command.record.note,
                  loggedAt: command.record.loggedAt,
                  correctsLogId: command.record.correctsLogId,
                  voidedAt: command.record.voidedAt,
                },
              }),
            ),
          );
          await tx
            .insert(workoutHistory)
            .values(this.toRecord(this.historyEntity(command.history)));
        });
        return;
      case "reclassifySet":
        await this.database.db.transaction(async (tx) => {
          const updated = await tx
            .update(workoutSetLogs)
            .set({ setKind: command.setKind })
            .where(
              and(
                eq(workoutSetLogs.seat, command.seat),
                eq(workoutSetLogs.id, command.id),
                isNull(workoutSetLogs.voidedAt),
              ),
            )
            .returning({ id: workoutSetLogs.id });
          if (updated.length !== 1) throw new WorkoutNotFoundError();
          await tx
            .insert(workoutHistory)
            .values(this.toRecord(this.historyEntity(command.history)));
        });
        return;
      case "suggestionStatus":
        await this.database.db
          .update(workoutProgressionSuggestions)
          .set({
            status: command.status,
            ...(command.sessionId !== undefined
              ? { sessionId: command.sessionId }
              : {}),
          })
          .where(
            and(
              eq(workoutProgressionSuggestions.seat, command.seat),
              eq(workoutProgressionSuggestions.id, command.id),
            ),
          );
        return;
      case "activity":
        await this.database.db.transaction(async (tx) => {
          await tx.insert(workoutActivityLogs).values(
            this.toRecord(
              WorkoutActivityEntity.create({
                seat: command.record.seat,
                activity: {
                  id: command.record.id,
                  name: command.record.name,
                  performedOn: command.record.performedOn,
                  durationSeconds: command.record.durationSeconds,
                  metrics: command.record.metrics,
                  note: command.record.note,
                  createdAt: command.record.createdAt,
                },
              }),
            ),
          );
          await tx
            .insert(workoutHistory)
            .values(this.toRecord(this.historyEntity(command.history)));
        });
        return;
      case "record": {
        const record = this.toRecord(
          WorkoutPersonalRecordEntity.create({
            seat: command.record.seat,
            record: {
              id: command.record.id,
              kind: command.record.kind,
              exerciseId: command.record.exerciseId,
              sessionId: command.record.sessionId,
              value: command.record.value,
              achievedAt: command.record.achievedAt,
            },
          }),
        );
        await this.database.db.transaction(async (tx) => {
          const existing = await tx
            .select()
            .from(workoutPersonalRecords)
            .where(
              and(
                eq(workoutPersonalRecords.seat, record.seat),
                eq(workoutPersonalRecords.kind, record.kind),
                record.exerciseId
                  ? eq(workoutPersonalRecords.exerciseId, record.exerciseId)
                  : isNull(workoutPersonalRecords.exerciseId),
              ),
            )
            .limit(1);
          if (existing[0]) {
            await tx
              .update(workoutPersonalRecords)
              .set({
                sessionId: record.sessionId,
                value: record.value,
                achievedAt: record.achievedAt,
              })
              .where(eq(workoutPersonalRecords.id, existing[0].id));
          } else {
            await tx.insert(workoutPersonalRecords).values(record);
          }
          await tx
            .insert(workoutHistory)
            .values(this.toRecord(this.historyEntity(command.history)));
        });
        return;
      }
      case "history":
        await this.database.db
          .insert(workoutHistory)
          .values(this.toRecord(this.historyEntity(command.record)));
        return;
    }
  }

  async delete({ where }: DeleteWorkoutOptions): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await tx
        .delete(workoutSessionExercises)
        .where(eq(workoutSessionExercises.sessionId, where.sessionId));
      await tx
        .delete(workoutSessionGroups)
        .where(eq(workoutSessionGroups.sessionId, where.sessionId));
    });
  }

  private async loadPreferences(
    seat: number,
  ): Promise<WorkoutPreferencesRecord> {
    const [row] = await this.database.db
      .select()
      .from(workoutPreferences)
      .where(eq(workoutPreferences.seat, seat))
      .limit(1);
    if (row) return this.toDomain(row);
    await this.database.db
      .insert(workoutPreferences)
      .values({
        ...this.toRecord(
          WorkoutPreferencesEntity.create({
            seat,
            revision: 0,
            defaultRestSeconds: DEFAULT_REST_SECONDS,
          }),
        ),
        revision: 0,
      })
      .onConflictDoNothing();
    return this.toDomain({
      seat,
      defaultRestSeconds: DEFAULT_REST_SECONDS,
      revision: 0,
    });
  }

  private async savePreferences(
    record: { seat: number; defaultRestSeconds: number },
    expectedRevision: number,
  ) {
    await this.loadPreferences(record.seat);
    const updated = await this.database.db
      .update(workoutPreferences)
      .set({
        defaultRestSeconds: record.defaultRestSeconds,
        revision: sql`${workoutPreferences.revision} + 1`,
      })
      .where(
        and(
          eq(workoutPreferences.seat, record.seat),
          eq(workoutPreferences.revision, expectedRevision),
        ),
      )
      .returning({ seat: workoutPreferences.seat });
    if (updated.length !== 1) throw new StaleWorkoutRevisionError();
  }

  private async saveExercise(
    command: Extract<WorkoutSaveCommand, { kind: "exercise" }>,
  ) {
    const entity = command.entity;
    await this.database.db.transaction(async (tx) => {
      if (command.isNew) {
        await tx.insert(workoutExercises).values({
          ...this.toRecord(entity),
          revision: 1,
        });
      } else {
        const updated = await tx
          .update(workoutExercises)
          .set({
            ...this.toRecord(entity),
            revision: sql`${workoutExercises.revision} + 1`,
          })
          .where(
            and(
              eq(workoutExercises.id, entity.id),
              eq(workoutExercises.seat, entity.seat),
              eq(workoutExercises.revision, command.expectedRevision),
            ),
          )
          .returning({ id: workoutExercises.id });
        if (updated.length !== 1) throw new StaleWorkoutRevisionError();
      }
      await tx
        .insert(workoutHistory)
        .values(this.toRecord(this.historyEntity(command.history)));
    });
  }

  private async saveRoutine(
    command: Extract<WorkoutSaveCommand, { kind: "routine" }>,
  ) {
    const entity = command.entity;
    const record = this.toRecord(entity);
    await this.database.db.transaction(async (tx) => {
      for (const exercise of command.newExercises) {
        await tx
          .insert(workoutExercises)
          .values({
            ...this.toRecord(exercise),
            revision: 1,
          })
          .onConflictDoNothing();
      }
      if (command.isNew) {
        await tx.insert(workoutRoutines).values({
          ...record.routine,
          revision: 1,
        });
      } else {
        const updated = await tx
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
              eq(workoutRoutines.revision, command.expectedRevision),
            ),
          )
          .returning({ id: workoutRoutines.id });
        if (updated.length !== 1) throw new StaleWorkoutRevisionError();
        await tx
          .delete(workoutRoutineExercises)
          .where(eq(workoutRoutineExercises.routineId, entity.id));
        await tx
          .delete(workoutRoutineGroups)
          .where(eq(workoutRoutineGroups.routineId, entity.id));
      }
      for (const group of record.groups) {
        await tx.insert(workoutRoutineGroups).values({
          ...group,
          revision: 1,
        });
      }
      for (const exercise of record.exercises) {
        await tx.insert(workoutRoutineExercises).values({
          ...exercise,
          revision: 1,
        });
      }
      await tx
        .insert(workoutHistory)
        .values(this.toRecord(this.historyEntity(command.history)));
    });
  }

  private async saveSession(
    command: Extract<WorkoutSaveCommand, { kind: "session" }>,
  ) {
    const entity = command.entity;
    const record = this.toRecord(entity);
    await this.database.db.transaction(async (tx) => {
      for (const exercise of command.newExercises ?? []) {
        await tx
          .insert(workoutExercises)
          .values({
            ...this.toRecord(exercise),
            revision: 1,
          })
          .onConflictDoNothing();
      }
      if (command.isNew) {
        await tx.insert(workoutSessions).values({
          ...record.session,
          revision: 1,
        });
      } else {
        const updated = await tx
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
              eq(workoutSessions.revision, command.expectedRevision),
            ),
          )
          .returning({ id: workoutSessions.id });
        if (updated.length !== 1) throw new StaleWorkoutRevisionError();
        if (entity.groups.length > 0) {
          const oldGroups = await tx
            .select()
            .from(workoutSessionGroups)
            .where(eq(workoutSessionGroups.sessionId, entity.id));
          const oldIds = new Set(oldGroups.map((group) => group.id));
          const sameGroups =
            entity.groups.length === oldGroups.length &&
            entity.groups.every((group) => oldIds.has(group.id));
          if (sameGroups) {
            if (command.history) {
              await tx
                .insert(workoutHistory)
                .values(this.toRecord(this.historyEntity(command.history)));
            }
            return;
          }
          for (const group of oldGroups) {
            await tx
              .update(workoutSessionGroups)
              .set({ sortOrder: group.sortOrder + 1000 })
              .where(eq(workoutSessionGroups.id, group.id));
          }
          for (const group of record.groups) {
            await tx.insert(workoutSessionGroups).values({
              ...group,
              revision: 1,
            });
          }
          for (const exercise of record.exercises) {
            await tx.insert(workoutSessionExercises).values({
              ...exercise,
              revision: 1,
            });
          }
          for (const log of entity.logs) {
            await tx
              .update(workoutSetLogs)
              .set({ groupId: log.groupId })
              .where(eq(workoutSetLogs.id, log.id));
          }
          await tx.delete(workoutSessionExercises).where(
            and(
              eq(workoutSessionExercises.sessionId, entity.id),
              inArray(
                workoutSessionExercises.groupId,
                oldGroups.map((group) => group.id),
              ),
            ),
          );
          if (oldGroups.length > 0) {
            await tx.delete(workoutSessionGroups).where(
              inArray(
                workoutSessionGroups.id,
                oldGroups.map((group) => group.id),
              ),
            );
          }
          if (command.history) {
            await tx
              .insert(workoutHistory)
              .values(this.toRecord(this.historyEntity(command.history)));
          }
          return;
        }
      }
      for (const group of record.groups) {
        await tx.insert(workoutSessionGroups).values({
          ...group,
          revision: 1,
        });
      }
      for (const exercise of record.exercises) {
        await tx.insert(workoutSessionExercises).values({
          ...exercise,
          revision: 1,
        });
      }
      if (command.history) {
        await tx
          .insert(workoutHistory)
          .values(this.toRecord(this.historyEntity(command.history)));
      }
    });
  }

  private async loadRoutine(
    seat: number,
    id: string,
  ): Promise<WorkoutRoutineEntity | null> {
    const [row] = await this.database.db
      .select()
      .from(workoutRoutines)
      .where(and(eq(workoutRoutines.seat, seat), eq(workoutRoutines.id, id)))
      .limit(1);
    if (!row) return null;
    const groups = await this.database.db
      .select()
      .from(workoutRoutineGroups)
      .where(eq(workoutRoutineGroups.routineId, id))
      .orderBy(asc(workoutRoutineGroups.sortOrder));
    const joins = await this.database.db
      .select()
      .from(workoutRoutineExercises)
      .where(eq(workoutRoutineExercises.routineId, id))
      .orderBy(asc(workoutRoutineExercises.sortOrder));
    const exerciseIds = [...new Set(joins.map((join) => join.exerciseId))];
    const exercises =
      exerciseIds.length === 0
        ? []
        : await this.database.db
            .select()
            .from(workoutExercises)
            .where(inArray(workoutExercises.id, exerciseIds));
    const names = new Map(exercises.map((item) => [item.id, item]));
    return this.toDomain({
      id: row.id,
      seat: row.seat,
      name: row.name,
      nameKey: row.nameKey,
      daysPerWeek: row.daysPerWeek,
      revision: row.revision,
      groups: groups.map((group) => ({
        id: group.id,
        seat: group.seat,
        routineId: group.routineId,
        sortOrder: group.sortOrder,
        kind: group.kind as DomainGroupKind,
        revision: group.revision,
        exercises: joins
          .filter((join) => join.groupId === group.id)
          .map((join) => ({
            id: join.id,
            seat: join.seat,
            routineId: join.routineId,
            groupId: join.groupId,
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
            revision: join.revision,
          })),
      })),
    });
  }

  private async loadSession(
    seat: number,
    id: string,
  ): Promise<WorkoutSessionEntity | null> {
    const [row] = await this.database.db
      .select()
      .from(workoutSessions)
      .where(and(eq(workoutSessions.seat, seat), eq(workoutSessions.id, id)))
      .limit(1);
    if (!row) return null;
    return this.hydrateSession(row);
  }

  private async hydrateSession(row: SessionRow): Promise<WorkoutSessionEntity> {
    const groups = await this.database.db
      .select()
      .from(workoutSessionGroups)
      .where(eq(workoutSessionGroups.sessionId, row.id))
      .orderBy(asc(workoutSessionGroups.sortOrder));
    const joins = await this.database.db
      .select()
      .from(workoutSessionExercises)
      .where(eq(workoutSessionExercises.sessionId, row.id))
      .orderBy(asc(workoutSessionExercises.sortOrder));
    const logs = await this.database.db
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
        : await this.database.db
            .select()
            .from(workoutExercises)
            .where(inArray(workoutExercises.id, exerciseIds));
    const names = new Map(exercises.map((item) => [item.id, item.name]));
    return this.toDomain({
      id: row.id,
      seat: row.seat,
      routineId: row.routineId,
      routineName: row.routineName,
      performedOn: row.performedOn,
      status: row.status as DomainSessionStatus,
      startedAt: row.startedAt,
      finalizedAt: row.finalizedAt,
      suggestionId: row.suggestionId,
      revision: row.revision,
      groups: groups.map((group) => ({
        id: group.id,
        seat: group.seat,
        sessionId: group.sessionId,
        sortOrder: group.sortOrder,
        kind: group.kind as DomainGroupKind,
        source: group.source as DomainSource,
        revision: group.revision,
        exercises: joins
          .filter((join) => join.groupId === group.id)
          .map((join) => ({
            id: join.id,
            seat: join.seat,
            sessionId: join.sessionId,
            groupId: join.groupId,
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
            revision: join.revision,
          })),
      })),
      logs: logs.map((log) => this.toDomain(log)),
    });
  }

  private toDomain(row: ExerciseRow): WorkoutExerciseEntity;
  private toDomain(record: WorkoutRoutineRecord): WorkoutRoutineEntity;
  private toDomain(record: WorkoutSessionRecord): WorkoutSessionEntity;
  private toDomain(
    row: InferSelectModel<typeof workoutPersonalRecords>,
  ): WorkoutPersonalRecord;
  private toDomain(
    row: InferSelectModel<typeof workoutPreferences>,
  ): WorkoutPreferencesRecord;
  private toDomain(
    row: InferSelectModel<typeof workoutProgressionSuggestions>,
  ): WorkoutSuggestionRecord;
  private toDomain(
    row: InferSelectModel<typeof workoutSetLogs>,
  ): WorkoutSetLogRecord;
  private toDomain(
    row: InferSelectModel<typeof workoutActivityLogs>,
  ): WorkoutActivityRecord;
  private toDomain(
    row: InferSelectModel<typeof workoutHistory>,
  ): WorkoutHistoryRecord;
  private toDomain(
    input:
      | ExerciseRow
      | WorkoutRoutineRecord
      | WorkoutSessionRecord
      | InferSelectModel<typeof workoutPersonalRecords>
      | InferSelectModel<typeof workoutPreferences>
      | InferSelectModel<typeof workoutProgressionSuggestions>
      | InferSelectModel<typeof workoutSetLogs>
      | InferSelectModel<typeof workoutActivityLogs>
      | InferSelectModel<typeof workoutHistory>,
  ):
    | WorkoutExerciseEntity
    | WorkoutRoutineEntity
    | WorkoutSessionEntity
    | WorkoutPersonalRecord
    | WorkoutPreferencesRecord
    | WorkoutSuggestionRecord
    | WorkoutSetLogRecord
    | WorkoutActivityRecord
    | WorkoutHistoryRecord {
    if ("effortKind" in input && "defaultSets" in input) {
      return WorkoutExerciseEntity.create({
        seat: input.seat,
        revision: input.revision,
        exercise: {
          id: input.id,
          name: input.name,
          notes: input.notes,
          effortKind: input.effortKind as DomainEffortKind,
          defaultSets: input.defaultSets,
          defaultReps: input.defaultReps,
          defaultHoldSeconds: input.defaultHoldSeconds,
          defaultLoad: input.defaultLoad,
          loadUnit: (input.loadUnit as DomainLoadUnit | null) ?? null,
          restSeconds: input.restSeconds,
        },
      });
    }
    if ("daysPerWeek" in input) {
      return WorkoutRoutineEntity.create({
        seat: input.seat,
        revision: input.revision,
        routine: {
          id: input.id,
          name: input.name,
          daysPerWeek: input.daysPerWeek,
          groups: input.groups.map((group) => ({
            id: group.id,
            kind: group.kind,
            sortOrder: group.sortOrder,
            exercises: group.exercises.map((exercise) => ({
              id: exercise.id,
              exerciseId: exercise.exerciseId,
              name: exercise.name,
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
            })),
          })),
        },
      });
    }
    if ("routineId" in input && "logs" in input) {
      return WorkoutSessionEntity.create({
        seat: input.seat,
        revision: input.revision,
        session: {
          id: input.id,
          routineId: input.routineId,
          routineName: input.routineName,
          performedOn: input.performedOn,
          status: input.status,
          startedAt: input.startedAt,
          finalizedAt: input.finalizedAt,
          suggestionId: input.suggestionId,
          groups: input.groups.map((group) => ({
            id: group.id,
            kind: group.kind,
            sortOrder: group.sortOrder,
            source: group.source,
            exercises: group.exercises.map((exercise) => ({
              id: exercise.id,
              exerciseId: exercise.exerciseId,
              name: exercise.name,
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
          })),
          logs: input.logs.map((log) => ({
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
    if ("defaultRestSeconds" in input) {
      return WorkoutPreferencesEntity.create({
        seat: input.seat,
        revision: input.revision,
        defaultRestSeconds: input.defaultRestSeconds,
      }).snapshot();
    }
    if ("suggestedExercises" in input) {
      return WorkoutSuggestionEntity.create({
        seat: input.seat,
        suggestion: {
          id: input.id,
          routineId: input.routineId,
          sessionId: input.sessionId,
          historySummary: input.historySummary,
          suggestedExercises: input.suggestedExercises,
          status: input.status,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
        },
      }).snapshot();
    }
    if ("setIndex" in input) {
      return WorkoutSetLogEntity.create({
        seat: input.seat,
        log: {
          id: input.id,
          sessionId: input.sessionId,
          groupId: input.groupId,
          exerciseId: input.exerciseId,
          setIndex: input.setIndex,
          setKind: input.setKind,
          reps: input.reps,
          holdSeconds: input.holdSeconds,
          load: input.load,
          loadUnit: input.loadUnit,
          note: input.note,
          loggedAt: input.loggedAt,
          correctsLogId: input.correctsLogId,
          voidedAt: input.voidedAt,
        },
      }).snapshot();
    }
    if ("durationSeconds" in input) {
      return WorkoutActivityEntity.create({
        seat: input.seat,
        activity: {
          id: input.id,
          name: input.name,
          performedOn: input.performedOn,
          durationSeconds: input.durationSeconds,
          metrics: input.metrics ?? null,
          note: input.note,
          createdAt: input.createdAt,
        },
      }).snapshot();
    }
    if ("summary" in input) {
      return WorkoutHistoryEntity.create({
        seat: input.seat,
        event: {
          id: input.id,
          kind: input.kind,
          at: input.at,
          summary: input.summary,
          exerciseId: input.exerciseId,
          routineId: input.routineId,
          sessionId: input.sessionId,
          activityId: input.activityId,
        },
      }).snapshot();
    }
    return WorkoutPersonalRecordEntity.create({
      seat: input.seat,
      record: {
        id: input.id,
        kind: input.kind,
        exerciseId: input.exerciseId,
        sessionId: input.sessionId,
        value: input.value,
        achievedAt: input.achievedAt,
      },
    }).snapshot();
  }

  private historyEntity(record: WorkoutHistoryRecord): WorkoutHistoryEntity {
    return WorkoutHistoryEntity.create({
      seat: record.seat,
      event: {
        id: record.id,
        kind: record.kind,
        at: record.at,
        summary: record.summary,
        exerciseId: record.exerciseId,
        routineId: record.routineId,
        sessionId: record.sessionId,
        activityId: record.activityId,
      },
    });
  }

  private toRecord(entity: WorkoutExerciseEntity): {
    id: string;
    seat: number;
    name: string;
    nameKey: string;
    notes: string;
    effortKind: WorkoutExerciseEntity["effortKind"];
    defaultSets: number | null;
    defaultReps: number | null;
    defaultHoldSeconds: number | null;
    defaultLoad: number | null;
    loadUnit: WorkoutExerciseEntity["loadUnit"];
    restSeconds: number | null;
  };
  private toRecord(entity: WorkoutPreferencesEntity): {
    seat: number;
    defaultRestSeconds: number;
  };
  private toRecord(entity: WorkoutSuggestionEntity): {
    id: string;
    seat: number;
    routineId: string;
    sessionId: string | null;
    historySummary: unknown;
    suggestedExercises: {
      kind: WorkoutSuggestionEntity["suggestedExercises"][number]["kind"];
      exercises: WorkoutSuggestionEntity["suggestedExercises"][number]["exercises"][number][];
    }[];
    status: WorkoutSuggestionEntity["status"];
    createdAt: string;
    expiresAt: string;
  };
  private toRecord(entity: WorkoutSetLogEntity): {
    id: string;
    seat: number;
    sessionId: string;
    groupId: string;
    exerciseId: string;
    setIndex: number;
    setKind: WorkoutSetLogEntity["setKind"];
    reps: number | null;
    holdSeconds: number | null;
    load: number;
    loadUnit: WorkoutSetLogEntity["loadUnit"];
    note: string;
    loggedAt: string;
    correctsLogId: string | null;
    voidedAt: string | null;
  };
  private toRecord(entity: WorkoutActivityEntity): {
    id: string;
    seat: number;
    name: string;
    nameKey: string;
    performedOn: string;
    durationSeconds: number | null;
    metrics: WorkoutActivityEntity["metrics"];
    note: string | null;
    createdAt: string;
  };
  private toRecord(entity: WorkoutPersonalRecordEntity): {
    id: string;
    seat: number;
    kind: WorkoutPersonalRecordEntity["kind"];
    exerciseId: string | null;
    sessionId: string;
    value: number;
    achievedAt: string;
  };
  private toRecord(entity: WorkoutHistoryEntity): {
    id: string;
    seat: number;
    kind: WorkoutHistoryEntity["kind"];
    at: string;
    summary: string;
    exerciseId: string | null;
    routineId: string | null;
    sessionId: string | null;
    activityId: string | null;
  };
  private toRecord(entity: WorkoutRoutineEntity): {
    routine: {
      id: string;
      seat: number;
      name: string;
      nameKey: string;
      daysPerWeek: number;
    };
    groups: {
      id: string;
      seat: number;
      routineId: string;
      sortOrder: number;
      kind: WorkoutRoutineEntity["groups"][number]["kind"];
    }[];
    exercises: {
      id: string;
      seat: number;
      routineId: string;
      groupId: string;
      exerciseId: string;
      sortOrder: number;
      plannedWarmupSets: number;
      plannedSets: number;
      plannedReps: number | null;
      plannedHoldSeconds: number | null;
      plannedLoad: number | null;
      loadUnit: WorkoutRoutineEntity["groups"][number]["exercises"][number]["loadUnit"];
      effortKind: WorkoutRoutineEntity["groups"][number]["exercises"][number]["effortKind"];
      untilFailure: boolean;
    }[];
  };
  private toRecord(entity: WorkoutSessionEntity): {
    session: {
      id: string;
      seat: number;
      routineId: string;
      routineName: string;
      performedOn: string;
      status: WorkoutSessionEntity["status"];
      startedAt: string | null;
      finalizedAt: string | null;
      suggestionId: string | null;
    };
    groups: {
      id: string;
      seat: number;
      sessionId: string;
      sortOrder: number;
      kind: WorkoutSessionEntity["groups"][number]["kind"];
      source: WorkoutSessionEntity["groups"][number]["source"];
    }[];
    exercises: {
      id: string;
      seat: number;
      sessionId: string;
      groupId: string;
      exerciseId: string;
      sortOrder: number;
      plannedWarmupSets: number;
      plannedSets: number;
      plannedReps: number | null;
      plannedHoldSeconds: number | null;
      plannedLoad: number | null;
      loadUnit: WorkoutSessionEntity["groups"][number]["exercises"][number]["loadUnit"];
      restSeconds: number | null;
      effortKind: WorkoutSessionEntity["groups"][number]["exercises"][number]["effortKind"];
      untilFailure: boolean;
      source: WorkoutSessionEntity["groups"][number]["exercises"][number]["source"];
    }[];
  };
  private toRecord(
    entity:
      | WorkoutExerciseEntity
      | WorkoutRoutineEntity
      | WorkoutSessionEntity
      | WorkoutPreferencesEntity
      | WorkoutSuggestionEntity
      | WorkoutSetLogEntity
      | WorkoutActivityEntity
      | WorkoutPersonalRecordEntity
      | WorkoutHistoryEntity,
  ) {
    if (entity instanceof WorkoutPreferencesEntity) {
      return {
        seat: entity.seat,
        defaultRestSeconds: entity.defaultRestSeconds,
      };
    }
    if (entity instanceof WorkoutSuggestionEntity) {
      return {
        id: entity.id,
        seat: entity.seat,
        routineId: entity.routineId,
        sessionId: entity.sessionId,
        historySummary: entity.historySummary,
        suggestedExercises: entity.suggestedExercises.map((group) => ({
          kind: group.kind,
          exercises: group.exercises.map((exercise) => ({ ...exercise })),
        })),
        status: entity.status,
        createdAt: entity.createdAt,
        expiresAt: entity.expiresAt,
      };
    }
    if (entity instanceof WorkoutSetLogEntity) {
      return {
        id: entity.id,
        seat: entity.seat,
        sessionId: entity.sessionId,
        groupId: entity.groupId,
        exerciseId: entity.exerciseId,
        setIndex: entity.setIndex,
        setKind: entity.setKind,
        reps: entity.reps,
        holdSeconds: entity.holdSeconds,
        load: entity.load,
        loadUnit: entity.loadUnit,
        note: entity.note,
        loggedAt: entity.loggedAt,
        correctsLogId: entity.correctsLogId,
        voidedAt: entity.voidedAt,
      };
    }
    if (entity instanceof WorkoutActivityEntity) {
      return {
        id: entity.id,
        seat: entity.seat,
        name: entity.name,
        nameKey: entity.nameKey,
        performedOn: entity.performedOn,
        durationSeconds: entity.durationSeconds,
        metrics: entity.metrics,
        note: entity.note,
        createdAt: entity.createdAt,
      };
    }
    if (entity instanceof WorkoutPersonalRecordEntity) {
      return {
        id: entity.id,
        seat: entity.seat,
        kind: entity.kind,
        exerciseId: entity.exerciseId,
        sessionId: entity.sessionId,
        value: entity.value,
        achievedAt: entity.achievedAt,
      };
    }
    if (entity instanceof WorkoutHistoryEntity) {
      return {
        id: entity.id,
        seat: entity.seat,
        kind: entity.kind,
        at: entity.at,
        summary: entity.summary,
        exerciseId: entity.exerciseId,
        routineId: entity.routineId,
        sessionId: entity.sessionId,
        activityId: entity.activityId,
      };
    }
    if (entity instanceof WorkoutExerciseEntity) {
      return {
        id: entity.id,
        seat: entity.seat,
        name: entity.name,
        nameKey: entity.nameKey,
        notes: entity.notes,
        effortKind: entity.effortKind,
        defaultSets: entity.defaultSets,
        defaultReps: entity.defaultReps,
        defaultHoldSeconds: entity.defaultHoldSeconds,
        defaultLoad: entity.defaultLoad,
        loadUnit: entity.loadUnit,
        restSeconds: entity.restSeconds,
      };
    }
    if (entity instanceof WorkoutRoutineEntity) {
      return {
        routine: {
          id: entity.id,
          seat: entity.seat,
          name: entity.name,
          nameKey: entity.nameKey,
          daysPerWeek: entity.daysPerWeek,
        },
        groups: entity.groups.map((group) => ({
          id: group.id,
          seat: entity.seat,
          routineId: entity.id,
          sortOrder: group.sortOrder,
          kind: group.kind,
        })),
        exercises: entity.groups.flatMap((group) =>
          group.exercises.map((exercise) => ({
            id: exercise.id,
            seat: entity.seat,
            routineId: entity.id,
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
    return {
      session: {
        id: entity.id,
        seat: entity.seat,
        routineId: entity.routineId,
        routineName: entity.routineName,
        performedOn: entity.performedOn,
        status: entity.status,
        startedAt: entity.startedAt,
        finalizedAt: entity.finalizedAt,
        suggestionId: entity.suggestionId,
      },
      groups: entity.groups.map((group) => ({
        id: group.id,
        seat: entity.seat,
        sessionId: entity.id,
        sortOrder: group.sortOrder,
        kind: group.kind,
        source: group.source,
      })),
      exercises: entity.groups.flatMap((group) =>
        group.exercises.map((exercise) => ({
          id: exercise.id,
          seat: entity.seat,
          sessionId: entity.id,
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
