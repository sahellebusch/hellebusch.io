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
  type DomainHistoryKind,
  type DomainLoadUnit,
  type DomainSessionStatus,
  type DomainSetKind,
  type DomainSource,
  type WorkoutActivityRecord,
  type WorkoutExerciseRecord,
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
    if ("preferences" in where) {
      return this.loadPreferences(where.preferences.seat);
    }
    if ("exercise" in where) {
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
      return rows[0] ? this.toExercise(rows[0]) : null;
    }
    if ("exerciseName" in where) {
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
      return rows[0] ? this.toExercise(rows[0]) : null;
    }
    if ("routine" in where) {
      return this.loadRoutine(where.routine.seat, where.routine.id);
    }
    if ("routineName" in where) {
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
    if ("session" in where) {
      return this.loadSession(where.session.seat, where.session.id);
    }
    if ("suggestion" in where) {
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
      return row ? this.toSuggestion(row) : null;
    }
    if (!("setLog" in where)) return null;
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
    return row ? this.toSetLog(row) : null;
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
        return rows.map((row) => this.toExercise(row));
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
        return rows.map((row) => this.toActivity(row));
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
        return rows.map((row) => this.toRecord(row));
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
        const items = rows.slice(0, limit).map((row) => this.toHistory(row));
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
        await this.savePreferences(command.record, command.expectedRevision);
        return;
      case "exercise":
        await this.saveExercise(command);
        return;
      case "routine":
        await this.saveRoutine(command);
        return;
      case "suggestion":
        await this.database.db.transaction(async (tx) => {
          await tx.insert(workoutProgressionSuggestions).values({
            id: command.record.id,
            seat: command.record.seat,
            routineId: command.record.routineId,
            sessionId: command.record.sessionId,
            historySummary: command.record.historySummary,
            suggestedExercises: command.record.suggestedExercises.map(
              (group) => ({
                kind: group.kind,
                exercises: group.exercises.map((exercise) => ({ ...exercise })),
              }),
            ),
            status: command.record.status,
            createdAt: command.record.createdAt,
            expiresAt: command.record.expiresAt,
          });
          if (command.history) {
            await tx.insert(workoutHistory).values(command.history);
          }
        });
        return;
      case "session":
        await this.saveSession(command);
        return;
      case "setLog":
        await this.database.db.transaction(async (tx) => {
          await tx.insert(workoutSetLogs).values(command.record);
          await tx.insert(workoutHistory).values(command.history);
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
          await tx.insert(workoutHistory).values(command.history);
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
          await tx.insert(workoutActivityLogs).values(command.record);
          await tx.insert(workoutHistory).values(command.history);
        });
        return;
      case "record":
        await this.database.db.transaction(async (tx) => {
          const existing = await tx
            .select()
            .from(workoutPersonalRecords)
            .where(
              and(
                eq(workoutPersonalRecords.seat, command.record.seat),
                eq(workoutPersonalRecords.kind, command.record.kind),
                command.record.exerciseId
                  ? eq(
                      workoutPersonalRecords.exerciseId,
                      command.record.exerciseId,
                    )
                  : isNull(workoutPersonalRecords.exerciseId),
              ),
            )
            .limit(1);
          if (existing[0]) {
            await tx
              .update(workoutPersonalRecords)
              .set({
                sessionId: command.record.sessionId,
                value: command.record.value,
                achievedAt: command.record.achievedAt,
              })
              .where(eq(workoutPersonalRecords.id, existing[0].id));
          } else {
            await tx.insert(workoutPersonalRecords).values(command.record);
          }
          await tx.insert(workoutHistory).values(command.history);
        });
        return;
      case "history":
        await this.database.db.insert(workoutHistory).values(command.record);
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
    if (row) {
      return {
        seat: row.seat,
        defaultRestSeconds: row.defaultRestSeconds,
        revision: row.revision,
      };
    }
    await this.database.db
      .insert(workoutPreferences)
      .values({
        seat,
        defaultRestSeconds: DEFAULT_REST_SECONDS,
        revision: 0,
      })
      .onConflictDoNothing();
    return {
      seat,
      defaultRestSeconds: DEFAULT_REST_SECONDS,
      revision: 0,
    };
  }

  private async savePreferences(
    record: WorkoutPreferencesRecord,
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
          revision: 1,
        });
      } else {
        const updated = await tx
          .update(workoutExercises)
          .set({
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
      await tx.insert(workoutHistory).values(command.history);
    });
  }

  private async saveRoutine(
    command: Extract<WorkoutSaveCommand, { kind: "routine" }>,
  ) {
    const entity = command.entity;
    await this.database.db.transaction(async (tx) => {
      for (const exercise of command.newExercises) {
        await tx
          .insert(workoutExercises)
          .values({
            id: exercise.id,
            seat: exercise.seat,
            name: exercise.name,
            nameKey: exercise.nameKey,
            notes: exercise.notes,
            effortKind: exercise.effortKind,
            defaultSets: exercise.defaultSets,
            defaultReps: exercise.defaultReps,
            defaultHoldSeconds: exercise.defaultHoldSeconds,
            defaultLoad: exercise.defaultLoad,
            loadUnit: exercise.loadUnit,
            restSeconds: exercise.restSeconds,
            revision: 1,
          })
          .onConflictDoNothing();
      }
      if (command.isNew) {
        await tx.insert(workoutRoutines).values({
          id: entity.id,
          seat: entity.seat,
          name: entity.name,
          nameKey: entity.nameKey,
          daysPerWeek: entity.daysPerWeek,
          revision: 1,
        });
      } else {
        const updated = await tx
          .update(workoutRoutines)
          .set({
            name: entity.name,
            nameKey: entity.nameKey,
            daysPerWeek: entity.daysPerWeek,
            revision: sql`${workoutRoutines.revision} + 1`,
          })
          .where(
            and(
              eq(workoutRoutines.id, entity.id),
              eq(workoutRoutines.seat, entity.seat),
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
      for (const group of entity.groups) {
        await tx.insert(workoutRoutineGroups).values({
          id: group.id,
          seat: entity.seat,
          routineId: entity.id,
          sortOrder: group.sortOrder,
          kind: group.kind,
          revision: 1,
        });
        for (const exercise of group.exercises) {
          await tx.insert(workoutRoutineExercises).values({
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
            revision: 1,
          });
        }
      }
      await tx.insert(workoutHistory).values(command.history);
    });
  }

  private async saveSession(
    command: Extract<WorkoutSaveCommand, { kind: "session" }>,
  ) {
    const entity = command.entity;
    await this.database.db.transaction(async (tx) => {
      for (const exercise of command.newExercises ?? []) {
        await tx
          .insert(workoutExercises)
          .values({
            id: exercise.id,
            seat: exercise.seat,
            name: exercise.name,
            nameKey: exercise.nameKey,
            notes: exercise.notes,
            effortKind: exercise.effortKind,
            defaultSets: exercise.defaultSets,
            defaultReps: exercise.defaultReps,
            defaultHoldSeconds: exercise.defaultHoldSeconds,
            defaultLoad: exercise.defaultLoad,
            loadUnit: exercise.loadUnit,
            restSeconds: exercise.restSeconds,
            revision: 1,
          })
          .onConflictDoNothing();
      }
      if (command.isNew) {
        await tx.insert(workoutSessions).values({
          id: entity.id,
          seat: entity.seat,
          routineId: entity.routineId,
          routineName: entity.routineName,
          performedOn: entity.performedOn,
          status: entity.status,
          startedAt: entity.startedAt,
          finalizedAt: entity.finalizedAt,
          suggestionId: entity.suggestionId,
          revision: 1,
        });
      } else {
        const updated = await tx
          .update(workoutSessions)
          .set({
            status: entity.status,
            startedAt: entity.startedAt,
            finalizedAt: entity.finalizedAt,
            suggestionId: entity.suggestionId,
            revision: sql`${workoutSessions.revision} + 1`,
          })
          .where(
            and(
              eq(workoutSessions.id, entity.id),
              eq(workoutSessions.seat, entity.seat),
              eq(workoutSessions.revision, command.expectedRevision),
            ),
          )
          .returning({ id: workoutSessions.id });
        if (updated.length !== 1) throw new StaleWorkoutRevisionError();
        if (entity.groups.length > 0) {
          const logs = await tx
            .select()
            .from(workoutSetLogs)
            .where(eq(workoutSetLogs.sessionId, entity.id));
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
              await tx.insert(workoutHistory).values(command.history);
            }
            return;
          }
          for (const group of oldGroups) {
            await tx
              .update(workoutSessionGroups)
              .set({ sortOrder: group.sortOrder + 1000 })
              .where(eq(workoutSessionGroups.id, group.id));
          }
          for (const group of entity.groups) {
            await tx.insert(workoutSessionGroups).values({
              id: group.id,
              seat: entity.seat,
              sessionId: entity.id,
              sortOrder: group.sortOrder,
              kind: group.kind,
              source: group.source,
              revision: 1,
            });
            for (const exercise of group.exercises) {
              await tx.insert(workoutSessionExercises).values({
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
                revision: 1,
              });
            }
          }
          for (const log of logs) {
            const nextGroup =
              entity.groups.find((group) =>
                group.exercises.some(
                  (exercise) => exercise.exerciseId === log.exerciseId,
                ),
              ) ?? entity.groups[0];
            if (nextGroup) {
              await tx
                .update(workoutSetLogs)
                .set({ groupId: nextGroup.id })
                .where(eq(workoutSetLogs.id, log.id));
            }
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
            await tx.insert(workoutHistory).values(command.history);
          }
          return;
        }
      }
      for (const group of entity.groups) {
        await tx.insert(workoutSessionGroups).values({
          id: group.id,
          seat: entity.seat,
          sessionId: entity.id,
          sortOrder: group.sortOrder,
          kind: group.kind,
          source: group.source,
          revision: 1,
        });
        for (const exercise of group.exercises) {
          await tx.insert(workoutSessionExercises).values({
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
            revision: 1,
          });
        }
      }
      if (command.history) {
        await tx.insert(workoutHistory).values(command.history);
      }
    });
  }

  private async loadRoutine(
    seat: number,
    id: string,
  ): Promise<WorkoutRoutineRecord | null> {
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
    return {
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
    };
  }

  private async loadSession(
    seat: number,
    id: string,
  ): Promise<WorkoutSessionRecord | null> {
    const [row] = await this.database.db
      .select()
      .from(workoutSessions)
      .where(and(eq(workoutSessions.seat, seat), eq(workoutSessions.id, id)))
      .limit(1);
    if (!row) return null;
    return this.hydrateSession(row);
  }

  private async hydrateSession(row: SessionRow): Promise<WorkoutSessionRecord> {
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
    return {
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
      logs: logs.map((log) => this.toSetLog(log)),
    };
  }

  private toExercise(row: ExerciseRow): WorkoutExerciseRecord {
    return {
      id: row.id,
      seat: row.seat,
      name: row.name,
      nameKey: row.nameKey,
      notes: row.notes,
      effortKind: row.effortKind as DomainEffortKind,
      defaultSets: row.defaultSets,
      defaultReps: row.defaultReps,
      defaultHoldSeconds: row.defaultHoldSeconds,
      defaultLoad: row.defaultLoad,
      loadUnit: (row.loadUnit as DomainLoadUnit | null) ?? null,
      restSeconds: row.restSeconds,
      revision: row.revision,
    };
  }

  private toSuggestion(
    row: InferSelectModel<typeof workoutProgressionSuggestions>,
  ): WorkoutSuggestionRecord {
    return {
      id: row.id,
      seat: row.seat,
      routineId: row.routineId,
      sessionId: row.sessionId,
      historySummary: row.historySummary,
      suggestedExercises: row.suggestedExercises,
      status: row.status as WorkoutSuggestionRecord["status"],
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  private toSetLog(
    row: InferSelectModel<typeof workoutSetLogs>,
  ): WorkoutSetLogRecord {
    return {
      id: row.id,
      seat: row.seat,
      sessionId: row.sessionId,
      groupId: row.groupId,
      exerciseId: row.exerciseId,
      setIndex: row.setIndex,
      setKind: row.setKind as DomainSetKind,
      reps: row.reps,
      holdSeconds: row.holdSeconds,
      load: row.load,
      loadUnit: row.loadUnit as DomainLoadUnit,
      note: row.note,
      loggedAt: row.loggedAt,
      correctsLogId: row.correctsLogId,
      voidedAt: row.voidedAt,
    };
  }

  private toActivity(
    row: InferSelectModel<typeof workoutActivityLogs>,
  ): WorkoutActivityRecord {
    return {
      id: row.id,
      seat: row.seat,
      name: row.name,
      nameKey: row.nameKey,
      performedOn: row.performedOn,
      durationSeconds: row.durationSeconds,
      metrics: row.metrics ?? null,
      note: row.note,
      createdAt: row.createdAt,
    };
  }

  private toRecord(
    row: InferSelectModel<typeof workoutPersonalRecords>,
  ): WorkoutPersonalRecord {
    return {
      id: row.id,
      seat: row.seat,
      kind: row.kind as WorkoutPersonalRecord["kind"],
      exerciseId: row.exerciseId,
      sessionId: row.sessionId,
      value: row.value,
      achievedAt: row.achievedAt,
    };
  }

  private toHistory(
    row: InferSelectModel<typeof workoutHistory>,
  ): WorkoutHistoryRecord {
    return {
      id: row.id,
      seat: row.seat,
      kind: row.kind as DomainHistoryKind,
      at: row.at,
      summary: row.summary,
      exerciseId: row.exerciseId,
      routineId: row.routineId,
      sessionId: row.sessionId,
      activityId: row.activityId,
    };
  }
}
