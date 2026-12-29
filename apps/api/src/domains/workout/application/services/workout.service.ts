import { Inject, Injectable } from "@nestjs/common";
import type {
  ContractInput,
  Input,
  PersonalRecord,
  Preview,
  SessionRecap,
  WeeklyRecap,
  WorkoutFacts,
  WorkoutSession,
  WorkoutSuggestion,
} from "@house/contract";
import { createUlid } from "../../../../shared/ddd/ulid";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "../../../settings/application/cqrs/queries/get-member-settings.query";
import {
  StagePreviewCommand,
  StagePreviewCommandHandler,
} from "../../../previews/application/cqrs/commands/stage-preview.command";
import { WorkoutExerciseEntity } from "../../domain/entities/workout-exercise.entity";
import { WorkoutRoutineEntity } from "../../domain/entities/workout-routine.entity";
import { WorkoutSessionEntity } from "../../domain/entities/workout-session.entity";
import {
  WorkoutNotFoundError,
  WorkoutRuleViolationError,
  WorkoutSuggestionFailedError,
} from "../../domain/errors/workout.error";
import { WorkoutRepositoryPort } from "../../domain/ports/workout-repository.port";
import { WorkoutSuggestionPort } from "../../domain/ports/workout-suggestion.port";
import { WorkoutCalendarDomainService } from "../../domain/services/workout-calendar.service";
import { WorkoutEffortDomainService } from "../../domain/services/workout-effort.service";
import {
  type StagedWorkoutPayload,
  WorkoutConfigurationDomainService,
} from "../../domain/services/workout-configuration.service";
import { WorkoutRecapDomainService } from "../../domain/services/workout-recap.service";
import { WorkoutSuggestionDomainService } from "../../domain/services/workout-suggestion.service";
import { WorkoutVolumeDomainService } from "../../domain/services/workout-volume.service";
import {
  nameKey,
  type DomainEffortKind,
  type DomainLoadUnit,
  type PlannedGroupInput,
  type WorkoutHistoryPage,
  type WorkoutPreferencesRecord,
  type WorkoutRoutineRecord,
  type WorkoutSessionRecord,
  type WorkoutSuggestionRecord,
} from "../../domain/types/workout.types";
import {
  toExerciseContract,
  toHistoryContract,
  toPreferencesContract,
  toRecordContract,
  toRoutineContract,
  toSessionContract,
  toSuggestionContract,
  toTodayContract,
} from "../mappers/workout.mapper";

export interface WorkoutSessionScope {
  readonly seat: number;
  readonly key: string;
}

@Injectable()
export class WorkoutService {
  constructor(
    @Inject(WorkoutRepositoryPort)
    private readonly repository: WorkoutRepositoryPort,
    @Inject(WorkoutSuggestionPort)
    private readonly suggestions: WorkoutSuggestionPort,
    @Inject(GetMemberSettingsQueryHandler)
    private readonly getMemberSettings: GetMemberSettingsQueryHandler,
    @Inject(StagePreviewCommandHandler)
    private readonly stagePreview: StagePreviewCommandHandler,
    @Inject(WorkoutConfigurationDomainService)
    private readonly configuration: WorkoutConfigurationDomainService,
    @Inject(WorkoutCalendarDomainService)
    private readonly calendar: WorkoutCalendarDomainService,
    @Inject(WorkoutVolumeDomainService)
    private readonly volume: WorkoutVolumeDomainService,
    @Inject(WorkoutEffortDomainService)
    private readonly effort: WorkoutEffortDomainService,
    @Inject(WorkoutSuggestionDomainService)
    private readonly suggestionRules: WorkoutSuggestionDomainService,
    @Inject(WorkoutRecapDomainService)
    private readonly recap: WorkoutRecapDomainService,
  ) {}

  async getPreferences(seat: number) {
    return toPreferencesContract(await this.preferences(seat));
  }

  async listExercises(seat: number, query?: string) {
    const items = (await this.repository.findMany({
      where: { collection: "exercise", seat, query },
    })) as WorkoutExerciseEntity[];
    return { items: items.map((item) => toExerciseContract(item.snapshot())) };
  }

  async listRoutines(seat: number) {
    const items = (await this.repository.findMany({
      where: { collection: "routine", seat },
    })) as WorkoutRoutineEntity[];
    return { items: items.map((item) => toRoutineContract(item.snapshot())) };
  }

  async getToday(seat: number) {
    const { today } = await this.clock(seat);
    const routines = (
      (await this.repository.findMany({
        where: { collection: "routine", seat },
      })) as WorkoutRoutineEntity[]
    ).map((routine) => routine.snapshot());
    const weekStart = this.calendar.weekStart(today);
    const weekSessions = (
      (await this.repository.findMany({
        where: { collection: "session", seat, from: weekStart, to: today },
      })) as WorkoutSessionEntity[]
    ).map((session) => session.snapshot());
    const sessions = weekSessions.filter(
      (session) => session.performedOn === today,
    );
    return toTodayContract({
      date: today,
      sessions,
      routines: routines.map((routine) => ({
        ...routine,
        completedThisWeek: weekSessions.filter(
          (session) =>
            session.routineId === routine.id && session.status === "done",
        ).length,
      })),
    });
  }

  async listHistory(seat: number, input: { cursor?: string; limit?: number }) {
    const page = (await this.repository.findMany({
      where: {
        collection: "history",
        seat,
        cursor: input.cursor,
        limit: input.limit ?? 50,
      },
    })) as WorkoutHistoryPage;
    return {
      items: page.items.map(toHistoryContract),
      ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
    };
  }

  async getFacts(
    seat: number,
    input: Input<"getWorkoutFacts">,
  ): Promise<WorkoutFacts> {
    switch (input.section) {
      case "exercises": {
        const { items } = await this.listExercises(seat, input.query);
        return {
          section: "exercises",
          exercises: items.map((item) => ({
            name: item.name,
            effortKind: item.effortKind,
            defaultSets: item.defaultSets,
            defaultReps: item.defaultReps,
            defaultHoldSeconds: item.defaultHoldSeconds,
            defaultLoad: item.defaultLoad,
            loadUnit: item.loadUnit,
          })),
        };
      }
      case "routines": {
        const { items } = await this.listRoutines(seat);
        return {
          section: "routines",
          routines: items.map((item) => ({
            name: item.name,
            daysPerWeek: item.daysPerWeek,
          })),
        };
      }
      case "today": {
        const today = await this.getToday(seat);
        return { section: "today", date: today.date, sessions: today.sessions };
      }
      case "history": {
        const page = await this.listHistory(seat, { limit: 20 });
        return { section: "history", events: page.items };
      }
      case "week":
        return {
          section: "week",
          recap: await this.getWeeklyRecap(seat, input.weekStart),
        };
    }
  }

  async saveExercise(
    scope: WorkoutSessionScope,
    input: Input<"saveExercise">,
  ): Promise<Preview> {
    const exercises = (
      (await this.repository.findMany({
        where: { collection: "exercise", seat: scope.seat },
      })) as WorkoutExerciseEntity[]
    ).map((exercise) => exercise.snapshot());
    return this.stage(
      scope,
      this.configuration.previewSaveExercise(scope.seat, exercises, input),
    );
  }

  async saveRoutine(
    scope: WorkoutSessionScope,
    input: Input<"saveRoutine">,
  ): Promise<Preview> {
    const [exercises, routines] = await Promise.all([
      (
        this.repository.findMany({
          where: { collection: "exercise", seat: scope.seat },
        }) as Promise<WorkoutExerciseEntity[]>
      ).then((rows) => rows.map((row) => row.snapshot())),
      (
        this.repository.findMany({
          where: { collection: "routine", seat: scope.seat },
        }) as Promise<WorkoutRoutineEntity[]>
      ).then((rows) => rows.map((row) => row.snapshot())),
    ]);
    return this.stage(
      scope,
      this.configuration.previewSaveRoutine(scope.seat, exercises, routines, {
        ...input,
        groups: input.groups as PlannedGroupInput[] | undefined,
      }),
    );
  }

  async updatePreferences(
    scope: WorkoutSessionScope,
    input: Input<"updateWorkoutPreferences">,
  ): Promise<Preview> {
    return this.stage(
      scope,
      this.configuration.previewPreferences(
        await this.preferences(scope.seat),
        input.defaultRestSeconds,
      ),
    );
  }

  stageOperation(
    scope: WorkoutSessionScope,
    operation: "saveExercise" | "saveRoutine" | "updateWorkoutPreferences",
    input:
      | Input<"saveExercise">
      | Input<"saveRoutine">
      | Input<"updateWorkoutPreferences">,
  ) {
    switch (operation) {
      case "saveExercise":
        return this.saveExercise(scope, input as Input<"saveExercise">);
      case "saveRoutine":
        return this.saveRoutine(scope, input as Input<"saveRoutine">);
      case "updateWorkoutPreferences":
        return this.updatePreferences(
          scope,
          input as Input<"updateWorkoutPreferences">,
        );
    }
  }

  async applyStagedPreview(
    seat: number,
    expectedRevision: number,
    rawPayload: unknown,
  ): Promise<void> {
    const payload = rawPayload as StagedWorkoutPayload;
    const { stamp } = await this.clock(seat);
    switch (payload.type) {
      case "saveExercise": {
        const entity = WorkoutExerciseEntity.create({
          seat,
          revision: expectedRevision,
          exercise: payload.exercise,
        });
        await this.repository.save({
          kind: "exercise",
          entity,
          isNew: payload.isNew,
          expectedRevision,
          history: this.history(
            seat,
            "exercise",
            stamp,
            payload.historySummary,
            {
              exerciseId: entity.id,
            },
          ),
        });
        return;
      }
      case "saveRoutine": {
        const entity = WorkoutRoutineEntity.create({
          seat,
          revision: expectedRevision,
          routine: {
            id: payload.id,
            name: payload.name,
            daysPerWeek: payload.daysPerWeek,
            groups: payload.groups,
          },
        });
        await this.repository.save({
          kind: "routine",
          entity,
          isNew: payload.isNew,
          expectedRevision,
          newExercises: payload.newExercises.map((exercise) =>
            WorkoutExerciseEntity.create({
              seat,
              revision: 0,
              exercise,
            }),
          ),
          history: this.history(
            seat,
            "routine",
            stamp,
            payload.historySummary,
            {
              routineId: entity.id,
            },
          ),
        });
        return;
      }
      case "updatePreferences":
        await this.repository.save({
          kind: "preferences",
          record: {
            seat,
            defaultRestSeconds: payload.defaultRestSeconds,
            revision: expectedRevision,
          },
          expectedRevision,
        });
        await this.repository.save({
          kind: "history",
          record: this.history(
            seat,
            "routine",
            stamp,
            payload.historySummary,
            {},
          ),
        });
    }
  }

  async suggestProgression(
    seat: number,
    input: ContractInput<"suggestProgression">,
  ): Promise<WorkoutSuggestion> {
    if (!this.suggestions.isConfigured()) {
      throw new WorkoutSuggestionFailedError();
    }
    const routine = await this.resolveRoutine(seat, input);
    const sessions = (
      (await this.repository.findMany({
        where: { collection: "session", seat, routineId: routine.id },
      })) as WorkoutSessionEntity[]
    ).map((session) => session.snapshot());
    const history = this.suggestionRules.assembleHistory(sessions);
    const current = this.suggestionRules.currentPlan(routine);
    let groups: ReturnType<WorkoutSuggestionDomainService["validateOutput"]>;
    try {
      const output = await this.suggestions.suggest({
        routineName: routine.name,
        current,
        history,
      });
      groups = this.suggestionRules.validateOutput(routine, output);
    } catch (error) {
      if (error instanceof WorkoutSuggestionFailedError) throw error;
      throw new WorkoutSuggestionFailedError(
        "Could not generate workout suggestions. Nothing was started.",
      );
    }
    const { stamp } = await this.clock(seat);
    const record: WorkoutSuggestionRecord = {
      id: createUlid(),
      seat,
      routineId: routine.id,
      sessionId: null,
      historySummary: history,
      suggestedExercises: groups,
      status: "pending",
      createdAt: stamp,
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
    await this.repository.save({
      kind: "suggestion",
      record,
      history: this.history(
        seat,
        "suggestion",
        stamp,
        `Suggested volume for ${routine.name}`,
        { routineId: routine.id },
      ),
    });
    return toSuggestionContract(
      record,
      routine,
      current.map((group) => ({
        kind: group.kind,
        exercises: group.exercises.map(
          ({ rationale: _, ...exercise }) => exercise,
        ),
      })),
    );
  }

  async getSuggestion(seat: number, id: string): Promise<WorkoutSuggestion> {
    const record = await this.requireSuggestion(seat, id);
    const routine = await this.requireRoutine(seat, record.routineId);
    const current = this.suggestionRules.currentPlan(routine);
    return toSuggestionContract(
      record,
      routine,
      current.map((group) => ({
        kind: group.kind,
        exercises: group.exercises.map(
          ({ rationale: _, ...exercise }) => exercise,
        ),
      })),
    );
  }

  async startSession(seat: number, routineId: string): Promise<WorkoutSession> {
    const routine = await this.requireRoutine(seat, routineId);
    const sessions = (
      (await this.repository.findMany({
        where: { collection: "session", seat, routineId: routine.id },
      })) as WorkoutSessionEntity[]
    ).map((session) => session.snapshot());
    if (sessions.some((row) => row.status === "done")) {
      throw new WorkoutRuleViolationError(
        "Review volume suggestions before starting this routine.",
      );
    }
    return this.openSession(seat, routine, {
      suggestionId: null,
      source: "routine",
      groups: routine.groups.map((group) => ({
        kind: group.kind,
        exercises: group.exercises.map((exercise) => ({
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          plannedLoad: exercise.plannedLoad,
          loadUnit: exercise.loadUnit,
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
        })),
      })),
    });
  }

  async acceptSuggestion(
    seat: number,
    input: ContractInput<"acceptSuggestion">,
  ): Promise<WorkoutSession> {
    const suggestion = await this.requireSuggestion(seat, input.id);
    if (suggestion.status !== "pending") {
      throw new WorkoutRuleViolationError(
        "That suggestion is no longer pending.",
      );
    }
    if (suggestion.expiresAt < new Date().toISOString()) {
      throw new WorkoutRuleViolationError("That suggestion expired.");
    }
    const routine = await this.requireRoutine(seat, suggestion.routineId);
    const groups = this.suggestionRules.validateOutput(routine, {
      groups: (input.groups ?? suggestion.suggestedExercises).map((group) => ({
        kind: group.kind,
        exercises: group.exercises.map((exercise) => ({
          ...exercise,
          rationale: "rationale" in exercise ? String(exercise.rationale) : "",
        })),
      })),
    });
    const started = await this.openSession(seat, routine, {
      suggestionId: suggestion.id,
      source: "suggestion",
      groups,
    });
    await this.repository.save({
      kind: "suggestionStatus",
      seat,
      id: suggestion.id,
      status: "accepted",
      sessionId: started.id,
    });
    return started;
  }

  async discardSuggestion(seat: number, id: string) {
    const suggestion = await this.requireSuggestion(seat, id);
    if (suggestion.status === "pending") {
      await this.repository.save({
        kind: "suggestionStatus",
        seat,
        id,
        status: "discarded",
      });
    }
    return {};
  }

  async getSession(seat: number, id: string): Promise<WorkoutSession> {
    const session = await this.requireSession(seat, id);
    const prefs = await this.preferences(seat);
    return toSessionContract(session, prefs.defaultRestSeconds);
  }

  async updateSession(
    seat: number,
    input: ContractInput<"updateSession">,
  ): Promise<WorkoutSession> {
    const session = await this.requireSession(seat, input.id);
    this.mutableSession(seat, session);
    const exercises = (
      (await this.repository.findMany({
        where: { collection: "exercise", seat },
      })) as WorkoutExerciseEntity[]
    ).map((exercise) => exercise.snapshot());
    const newExercises: WorkoutExerciseEntity[] = [];
    const library = [...exercises];
    const groups = input.groups.map((group, groupIndex) => ({
      id: createUlid(),
      kind: group.kind,
      sortOrder: groupIndex,
      source: "user" as const,
      exercises: group.exercises.map((exercise, exerciseIndex) => {
        const found =
          (exercise.exerciseId &&
            library.find((row) => row.id === exercise.exerciseId)) ||
          library.find((row) => row.nameKey === nameKey(exercise.name));
        const exerciseId = found?.id ?? createUlid();
        const target = this.effort.resolveTarget({
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          fallback: found
            ? {
                effortKind: found.effortKind,
                defaultReps: found.defaultReps,
                defaultHoldSeconds: found.defaultHoldSeconds,
              }
            : undefined,
        });
        if (found && found.effortKind !== target.effortKind) {
          throw new WorkoutRuleViolationError(
            "A saved exercise keeps its reps or hold kind.",
          );
        }
        if (!found) {
          const created = WorkoutExerciseEntity.create({
            seat,
            revision: 0,
            exercise: {
              id: exerciseId,
              name: exercise.name,
              notes: "",
              effortKind: target.effortKind,
              defaultSets: exercise.plannedSets,
              defaultReps: target.plannedReps,
              defaultHoldSeconds: target.plannedHoldSeconds,
              defaultLoad: exercise.plannedLoad ?? null,
              loadUnit: exercise.loadUnit ?? "lb",
              restSeconds: exercise.restSeconds ?? null,
            },
          });
          newExercises.push(created);
          library.push({
            id: created.id,
            seat,
            name: created.name,
            nameKey: created.nameKey,
            notes: created.notes,
            effortKind: created.effortKind,
            defaultSets: created.defaultSets,
            defaultReps: created.defaultReps,
            defaultHoldSeconds: created.defaultHoldSeconds,
            defaultLoad: created.defaultLoad,
            loadUnit: created.loadUnit,
            restSeconds: created.restSeconds,
            revision: 0,
          });
        }
        return {
          id: createUlid(),
          exerciseId,
          name: found?.name ?? exercise.name,
          sortOrder: exerciseIndex,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: target.plannedReps,
          plannedHoldSeconds: target.plannedHoldSeconds,
          plannedLoad: exercise.plannedLoad ?? null,
          loadUnit: (exercise.loadUnit ??
            found?.loadUnit ??
            "lb") as DomainLoadUnit,
          restSeconds: exercise.restSeconds ?? found?.restSeconds ?? null,
          effortKind: target.effortKind,
          untilFailure: target.untilFailure,
          source: "user" as const,
        };
      }),
    }));
    const entity = WorkoutSessionEntity.create({
      seat,
      revision: session.revision,
      session: {
        ...this.sessionProps(session),
        groups,
        logs: this.sessionProps(session).logs,
      },
    });
    await this.repository.save({
      kind: "session",
      entity,
      isNew: false,
      expectedRevision: session.revision,
      newExercises,
    });
    return this.getSession(seat, session.id);
  }

  async logSet(seat: number, input: ContractInput<"logSet">) {
    const session = await this.requireSession(seat, input.sessionId);
    this.mutableSession(seat, session);
    const group = session.groups.find((item) => item.id === input.groupId);
    const planned = group?.exercises.find(
      (item) => item.exerciseId === input.exerciseId,
    );
    if (!planned) {
      throw new WorkoutRuleViolationError(
        "That exercise is not on this session.",
      );
    }
    const logged = this.effort.assertLog(planned.effortKind, input);
    const { stamp } = await this.clock(seat);
    const setIndex = session.logs.filter(
      (log) =>
        log.exerciseId === input.exerciseId &&
        log.setKind === input.setKind &&
        log.voidedAt === null,
    ).length;
    const record = {
      id: createUlid(),
      seat,
      sessionId: session.id,
      groupId: input.groupId,
      exerciseId: input.exerciseId,
      setIndex,
      setKind: input.setKind,
      reps: logged.reps,
      holdSeconds: logged.holdSeconds,
      load: input.load,
      loadUnit: input.loadUnit,
      note: input.note ?? "",
      loggedAt: stamp,
      correctsLogId: null,
      voidedAt: null,
    };
    await this.repository.save({
      kind: "setLog",
      record,
      history: this.history(seat, "set", stamp, `Logged ${input.setKind} set`, {
        sessionId: session.id,
        exerciseId: input.exerciseId,
      }),
    });
    const records =
      input.setKind === "working"
        ? await this.checkExerciseRecord(
            seat,
            session.id,
            input.exerciseId,
            stamp,
          )
        : [];
    return { session: await this.getSession(seat, session.id), records };
  }

  async reclassifySet(seat: number, input: ContractInput<"reclassifySet">) {
    const log = (await this.repository.findOne({
      where: { setLog: { collection: "setLog", seat, id: input.logId } },
    })) as { sessionId: string; exerciseId: string } | null;
    if (!log) throw new WorkoutNotFoundError();
    const session = await this.requireSession(seat, log.sessionId);
    this.mutableSession(seat, session);
    const { stamp } = await this.clock(seat);
    await this.repository.save({
      kind: "reclassifySet",
      seat,
      id: input.logId,
      setKind: input.setKind,
      history: this.history(seat, "corrected", stamp, "Reclassified a set", {
        sessionId: session.id,
      }),
    });
    const records =
      input.setKind === "working"
        ? await this.checkExerciseRecord(
            seat,
            session.id,
            log.exerciseId,
            stamp,
          )
        : [];
    return { session: await this.getSession(seat, session.id), records };
  }

  async finalizeSession(scope: WorkoutSessionScope, id: string) {
    const seat = scope.seat;
    const session = await this.requireSession(seat, id);
    this.mutableSession(seat, session);
    const { stamp } = await this.clock(seat);
    const entity = WorkoutSessionEntity.create({
      seat,
      revision: session.revision,
      session: {
        ...this.sessionProps(session),
        status: "done",
        finalizedAt: stamp,
      },
    });
    await this.repository.save({
      kind: "session",
      entity,
      isNew: false,
      expectedRevision: session.revision,
      history: this.history(
        seat,
        "session",
        stamp,
        `Finished ${session.routineName}`,
        {
          sessionId: session.id,
          routineId: session.routineId,
        },
      ),
    });
    const records = await this.checkSessionRecord(seat, session.id, stamp);
    const preview = await this.learnRoutineLoads(scope, session);
    return {
      recap: await this.getSessionRecap(seat, id),
      records,
      ...(preview ? { preview } : {}),
    };
  }

  async getSessionRecap(seat: number, id: string): Promise<SessionRecap> {
    const session = await this.requireSession(seat, id);
    if (session.status !== "done") {
      throw new WorkoutRuleViolationError("Recap is available after finalize.");
    }
    const prefs = await this.preferences(seat);
    const records = (await this.repository.findMany({
      where: { collection: "record", seat, sessionId: id },
    })) as import("../../domain/types/workout.types").WorkoutPersonalRecord[];
    const summary = this.recap.sessionRecap(session, records);
    return {
      session: toSessionContract(session, prefs.defaultRestSeconds),
      workingVolume: summary.workingVolume,
      warmupSets: summary.warmupSets,
      records: summary.records.map((row) =>
        toRecordContract(
          row,
          session.groups
            .flatMap((group) => group.exercises)
            .find((exercise) => exercise.exerciseId === row.exerciseId)?.name ??
            null,
        ),
      ),
    };
  }

  async getWeeklyRecap(seat: number, weekStart?: string): Promise<WeeklyRecap> {
    const { today } = await this.clock(seat);
    const start = weekStart ?? this.calendar.weekStart(today);
    const end = this.calendar.addDays(start, 6);
    const priorStart = this.calendar.addDays(start, -7);
    const priorEnd = this.calendar.addDays(start, -1);
    const [sessions, activities, records, priorSessions, priorActivities] =
      await Promise.all([
        (
          this.repository.findMany({
            where: { collection: "session", seat, from: start, to: end },
          }) as Promise<WorkoutSessionEntity[]>
        ).then((rows) => rows.map((row) => row.snapshot())),
        this.repository.findMany({
          where: { collection: "activity", seat, from: start, to: end },
        }) as Promise<
          import("../../domain/types/workout.types").WorkoutActivityRecord[]
        >,
        this.repository.findMany({
          where: { collection: "record", seat },
        }) as Promise<
          import("../../domain/types/workout.types").WorkoutPersonalRecord[]
        >,
        (
          this.repository.findMany({
            where: {
              collection: "session",
              seat,
              from: priorStart,
              to: priorEnd,
            },
          }) as Promise<WorkoutSessionEntity[]>
        ).then((rows) => rows.map((row) => row.snapshot())),
        this.repository.findMany({
          where: {
            collection: "activity",
            seat,
            from: priorStart,
            to: priorEnd,
          },
        }) as Promise<
          import("../../domain/types/workout.types").WorkoutActivityRecord[]
        >,
      ]);
    const weekly = this.recap.weekly({
      weekStart: start,
      weekEnd: end,
      sessions,
      activities,
      records,
      priorSessions,
      priorActivities,
    });
    return {
      ...weekly,
      records: weekly.records.map((row) => toRecordContract(row, null)),
    };
  }

  async listActivityNames(seat: number) {
    const names = (await this.repository.findMany({
      where: { collection: "activityName", seat },
    })) as string[];
    return { names };
  }

  async logActivity(seat: number, input: ContractInput<"logActivity">) {
    const { today, stamp } = await this.clock(seat);
    const record = {
      id: createUlid(),
      seat,
      name: input.name.trim(),
      nameKey: nameKey(input.name),
      performedOn: input.performedOn ?? today,
      durationSeconds: input.durationSeconds ?? null,
      metrics: input.metrics ?? null,
      note: input.note ?? null,
      createdAt: stamp,
    };
    await this.repository.save({
      kind: "activity",
      record,
      history: this.history(seat, "activity", stamp, `Logged ${record.name}`, {
        activityId: record.id,
      }),
    });
    return {
      id: record.id,
      name: record.name,
      performedOn: record.performedOn,
    };
  }

  private async checkExerciseRecord(
    seat: number,
    sessionId: string,
    exerciseId: string,
    stamp: string,
  ): Promise<PersonalRecord[]> {
    const session = await this.requireSession(seat, sessionId);
    const existing = (await this.repository.findMany({
      where: { collection: "record", seat },
    })) as import("../../domain/types/workout.types").WorkoutPersonalRecord[];
    const exerciseVolume = this.volume.exerciseVolume(session.logs, exerciseId);
    const result = this.volume.newlyBrokenRecords({
      seat,
      sessionId,
      exerciseId,
      exerciseVolume,
      existing,
      achievedAt: stamp,
      createId: createUlid,
    });
    for (const record of result.records) {
      await this.repository.save({
        kind: "record",
        record,
        history: this.history(
          seat,
          "record",
          stamp,
          `New ${record.kind} record`,
          { sessionId, exerciseId: record.exerciseId },
        ),
      });
    }
    const name =
      session.groups
        .flatMap((group) => group.exercises)
        .find((exercise) => exercise.exerciseId === exerciseId)?.name ?? null;
    return result.celebrations.map((item) => ({
      kind: item.kind,
      exerciseId: item.exerciseId,
      exerciseName: item.exerciseId ? name : null,
      value: item.value,
      previousValue: item.previousValue,
    }));
  }

  private async checkSessionRecord(
    seat: number,
    sessionId: string,
    stamp: string,
  ): Promise<PersonalRecord[]> {
    const session = await this.requireSession(seat, sessionId);
    const existing = (await this.repository.findMany({
      where: { collection: "record", seat },
    })) as import("../../domain/types/workout.types").WorkoutPersonalRecord[];
    const result = this.volume.newlyBrokenRecords({
      seat,
      sessionId,
      exerciseId: session.groups[0]?.exercises[0]?.exerciseId ?? sessionId,
      exerciseVolume: 0,
      sessionVolume: this.volume.volume(session.logs),
      existing,
      achievedAt: stamp,
      createId: createUlid,
    });
    const sessionRecords = result.records.filter(
      (row) => row.kind === "session_volume",
    );
    for (const record of sessionRecords) {
      await this.repository.save({
        kind: "record",
        record,
        history: this.history(
          seat,
          "record",
          stamp,
          "New session volume record",
          {
            sessionId,
          },
        ),
      });
    }
    return result.celebrations
      .filter((item) => item.kind === "session_volume")
      .map((item) => ({
        kind: item.kind,
        exerciseId: null,
        exerciseName: null,
        value: item.value,
        previousValue: item.previousValue,
      }));
  }

  private stage(
    scope: WorkoutSessionScope,
    change: {
      action: string;
      expectedRevision: number;
      title: string;
      changes: Preview["changes"];
      payload: StagedWorkoutPayload;
    },
  ): Preview {
    return this.stagePreview.execute(
      new StagePreviewCommand({
        seat: scope.seat,
        sessionKey: scope.key,
        domain: "workout",
        action: change.action,
        payload: change.payload,
        expectedRevision: change.expectedRevision,
        title: change.title,
        changes: change.changes,
      }),
    );
  }

  private async preferences(seat: number) {
    return (await this.repository.findOne({
      where: { preferences: { collection: "preferences", seat } },
    })) as WorkoutPreferencesRecord;
  }

  private async openSession(
    seat: number,
    routine: WorkoutRoutineRecord,
    input: {
      suggestionId: string | null;
      source: "routine" | "suggestion";
      groups: readonly {
        kind: "straight" | "superset";
        exercises: readonly {
          exerciseId: string;
          name: string;
          plannedWarmupSets: number;
          plannedSets: number;
          plannedReps: number | null;
          plannedHoldSeconds: number | null;
          plannedLoad: number | null;
          loadUnit: DomainLoadUnit;
          effortKind: DomainEffortKind;
          untilFailure: boolean;
        }[];
      }[];
    },
  ): Promise<WorkoutSession> {
    const { today, stamp } = await this.clock(seat);
    const active = (
      (await this.repository.findMany({
        where: {
          collection: "session",
          seat,
          status: "in_progress",
        },
      })) as WorkoutSessionEntity[]
    ).map((session) => session.snapshot());
    if (active.length > 0) {
      throw new WorkoutRuleViolationError(
        "Finish the workout already in progress first.",
      );
    }
    const entity = WorkoutSessionEntity.create({
      seat,
      revision: 0,
      session: {
        id: createUlid(),
        routineId: routine.id,
        routineName: routine.name,
        performedOn: today,
        status: "in_progress",
        startedAt: stamp,
        finalizedAt: null,
        suggestionId: input.suggestionId,
        groups: input.groups.map((group, groupIndex) => ({
          id: createUlid(),
          kind: group.kind,
          sortOrder: groupIndex,
          source: input.source,
          exercises: group.exercises.map((exercise, exerciseIndex) => {
            const planned = routine.groups
              .flatMap((item) => item.exercises)
              .find((item) => item.exerciseId === exercise.exerciseId);
            return {
              id: createUlid(),
              exerciseId: exercise.exerciseId,
              name: exercise.name,
              sortOrder: exerciseIndex,
              plannedWarmupSets: exercise.plannedWarmupSets,
              plannedSets: exercise.plannedSets,
              plannedReps: exercise.plannedReps,
              plannedHoldSeconds: exercise.plannedHoldSeconds,
              plannedLoad: exercise.plannedLoad,
              loadUnit: exercise.loadUnit,
              restSeconds: planned?.restSeconds ?? null,
              effortKind: exercise.effortKind,
              untilFailure: exercise.untilFailure,
              source: input.source,
            };
          }),
        })),
        logs: [],
      },
    });
    await this.repository.save({
      kind: "session",
      entity,
      isNew: true,
      expectedRevision: 0,
      history: this.history(seat, "session", stamp, `Started ${routine.name}`, {
        routineId: routine.id,
        sessionId: entity.id,
      }),
    });
    return this.getSession(seat, entity.id);
  }

  private async learnRoutineLoads(
    scope: WorkoutSessionScope,
    session: WorkoutSessionRecord,
  ) {
    const seat = scope.seat;
    const routine = await this.requireRoutine(seat, session.routineId);
    let changed = false;
    const groups = routine.groups.map((group) => ({
      id: group.id,
      kind: group.kind,
      sortOrder: group.sortOrder,
      exercises: group.exercises.map((exercise) => {
        if (exercise.plannedLoad !== null) {
          return {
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
          };
        }
        const last = session.logs
          .filter(
            (log) =>
              log.exerciseId === exercise.exerciseId &&
              log.setKind === "working" &&
              log.voidedAt === null,
          )
          .at(-1);
        if (!last) {
          return {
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
          };
        }
        changed = true;
        return {
          id: exercise.id,
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          sortOrder: exercise.sortOrder,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          plannedLoad: last.load,
          loadUnit: last.loadUnit,
          restSeconds: exercise.restSeconds,
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
        };
      }),
    }));
    if (!changed) return;
    WorkoutRoutineEntity.create({
      seat,
      revision: routine.revision,
      routine: {
        id: routine.id,
        name: routine.name,
        daysPerWeek: routine.daysPerWeek,
        groups,
      },
    });
    return this.stage(scope, {
      action: "saveRoutine",
      expectedRevision: routine.revision,
      title: `Save learned loads for ${routine.name}`,
      changes: [
        {
          label: "Routine loads",
          before: "Not set",
          after: "Logged working-set loads",
        },
      ],
      payload: {
        type: "saveRoutine",
        isNew: false,
        id: routine.id,
        name: routine.name,
        daysPerWeek: routine.daysPerWeek,
        groups,
        newExercises: [],
        historySummary: `Learned loads for ${routine.name}`,
      },
    });
  }

  private async requireRoutine(seat: number, id: string) {
    const routine = (await this.repository.findOne({
      where: { routine: { collection: "routine", seat, id } },
    })) as WorkoutRoutineEntity | null;
    if (!routine) throw new WorkoutNotFoundError("That routine was not found.");
    return routine.snapshot();
  }

  private async requireSession(seat: number, id: string) {
    const session = (await this.repository.findOne({
      where: { session: { collection: "session", seat, id } },
    })) as WorkoutSessionEntity | null;
    if (!session) throw new WorkoutNotFoundError("That session was not found.");
    return session.snapshot();
  }

  private async requireSuggestion(seat: number, id: string) {
    const suggestion = (await this.repository.findOne({
      where: { suggestion: { collection: "suggestion", seat, id } },
    })) as WorkoutSuggestionRecord | null;
    if (!suggestion) {
      throw new WorkoutNotFoundError("That suggestion was not found.");
    }
    return suggestion;
  }

  private async resolveRoutine(
    seat: number,
    input: ContractInput<"suggestProgression">,
  ) {
    if (input.routineId) return this.requireRoutine(seat, input.routineId);
    if (input.name) {
      const routine = (await this.repository.findOne({
        where: {
          routineName: {
            collection: "routine",
            seat,
            nameKey: nameKey(input.name),
          },
        },
      })) as WorkoutRoutineEntity | null;
      if (routine) return routine.snapshot();
    }
    throw new WorkoutRuleViolationError("Choose a routine to start.");
  }

  private async clock(seat: number) {
    const settings = await this.getMemberSettings.execute(
      new GetMemberSettingsQuery({ seat }),
    );
    return {
      today: this.calendar.localDate(settings.preferences.timeZone),
      stamp: this.calendar.localStamp(settings.preferences.timeZone),
    };
  }

  private sessionProps(session: WorkoutSessionRecord) {
    return {
      id: session.id,
      routineId: session.routineId,
      routineName: session.routineName,
      performedOn: session.performedOn,
      status: session.status,
      startedAt: session.startedAt,
      finalizedAt: session.finalizedAt,
      suggestionId: session.suggestionId,
      groups: session.groups.map((group) => ({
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
      logs: session.logs.map((log) => ({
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
    };
  }

  private mutableSession(seat: number, session: WorkoutSessionRecord) {
    WorkoutSessionEntity.create({
      seat,
      revision: session.revision,
      session: this.sessionProps(session),
    }).assertMutable();
  }

  private history(
    seat: number,
    kind: import("../../domain/types/workout.types").DomainHistoryKind,
    at: string,
    summary: string,
    ids: {
      exerciseId?: string | null;
      routineId?: string | null;
      sessionId?: string | null;
      activityId?: string | null;
    },
  ) {
    return {
      id: createUlid(),
      seat,
      kind,
      at,
      summary,
      exerciseId: ids.exerciseId ?? null,
      routineId: ids.routineId ?? null,
      sessionId: ids.sessionId ?? null,
      activityId: ids.activityId ?? null,
    };
  }
}
