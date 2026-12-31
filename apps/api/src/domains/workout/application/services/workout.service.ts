import { Inject, Injectable } from "@nestjs/common";
import type {
  ContractInput,
  Input,
  PersonalRecord,
  Preview,
  HouseholdCalendar,
  SessionRecap,
  WeeklyRecap,
  WorkoutFacts,
  WorkoutSession,
  WorkoutSuggestion,
} from "@house/contract";
import { household } from "../../../identity/domain/contracts/household-roster";
import { createUlid } from "../../../../shared/ddd/ulid";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "../../../settings/application/cqrs/queries/get-member-settings.query";
import {
  StagePreviewCommand,
  StagePreviewCommandHandler,
} from "../../../previews/application/cqrs/commands/stage-preview.command";
import { WorkoutRoutineAggregate } from "../../domain/aggregates/workout-routine.aggregate";
import { WorkoutSessionAggregate } from "../../domain/aggregates/workout-session.aggregate";
import { WorkoutActivityEntity } from "../../domain/entities/workout-activity.entity";
import { WorkoutExerciseEntity } from "../../domain/entities/workout-exercise.entity";
import { WorkoutHistoryEntity } from "../../domain/entities/workout-history.entity";
import { WorkoutPersonalRecordEntity } from "../../domain/entities/workout-personal-record.entity";
import { WorkoutPreferencesEntity } from "../../domain/entities/workout-preferences.entity";
import { WorkoutSuggestionEntity } from "../../domain/entities/workout-suggestion.entity";
import {
  WorkoutNotFoundError,
  WorkoutRuleViolationError,
  WorkoutSuggestionFailedError,
} from "../../domain/errors/workout.error";
import { WorkoutActivityRepositoryPort } from "../../domain/ports/workout-activity-repository.port";
import { WorkoutExerciseRepositoryPort } from "../../domain/ports/workout-exercise-repository.port";
import { WorkoutHistoryRepositoryPort } from "../../domain/ports/workout-history-repository.port";
import { WorkoutPersonalRecordRepositoryPort } from "../../domain/ports/workout-personal-record-repository.port";
import { WorkoutPreferencesRepositoryPort } from "../../domain/ports/workout-preferences-repository.port";
import { WorkoutRoutineRepositoryPort } from "../../domain/ports/workout-routine-repository.port";
import { WorkoutSessionRepositoryPort } from "../../domain/ports/workout-session-repository.port";
import { WorkoutSuggestionPort } from "../../domain/ports/workout-suggestion.port";
import { WorkoutSuggestionRepositoryPort } from "../../domain/ports/workout-suggestion-repository.port";
import { WorkoutUnitOfWorkPort } from "../../domain/ports/workout-unit-of-work.port";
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
  type DomainHistoryKind,
  type DomainLoadUnit,
  type PlannedGroupInput,
  type WorkoutRoutineRecord,
  type WorkoutSessionRecord,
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
    @Inject(WorkoutPreferencesRepositoryPort)
    private readonly preferencesRepo: WorkoutPreferencesRepositoryPort,
    @Inject(WorkoutExerciseRepositoryPort)
    private readonly exercises: WorkoutExerciseRepositoryPort,
    @Inject(WorkoutRoutineRepositoryPort)
    private readonly routines: WorkoutRoutineRepositoryPort,
    @Inject(WorkoutSessionRepositoryPort)
    private readonly sessions: WorkoutSessionRepositoryPort,
    @Inject(WorkoutSuggestionRepositoryPort)
    private readonly suggestionRepo: WorkoutSuggestionRepositoryPort,
    @Inject(WorkoutActivityRepositoryPort)
    private readonly activities: WorkoutActivityRepositoryPort,
    @Inject(WorkoutPersonalRecordRepositoryPort)
    private readonly records: WorkoutPersonalRecordRepositoryPort,
    @Inject(WorkoutHistoryRepositoryPort)
    private readonly historyRepo: WorkoutHistoryRepositoryPort,
    @Inject(WorkoutUnitOfWorkPort)
    private readonly unitOfWork: WorkoutUnitOfWorkPort,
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
    return toPreferencesContract((await this.preferences(seat)).snapshot());
  }

  async listExercises(_scope: WorkoutSessionScope, query?: string) {
    const items = await this.exercises.findMany({
      where: query ? { query } : undefined,
    });
    return { items: items.map((item) => toExerciseContract(item.snapshot())) };
  }

  async listRoutines(seat: number) {
    const items = await this.routines.findMany({ where: { seat } });
    return { items: items.map((item) => toRoutineContract(item.snapshot())) };
  }

  async getToday(seat: number) {
    const { today } = await this.clock(seat);
    const routines = (await this.routines.findMany({ where: { seat } })).map(
      (routine) => routine.snapshot(),
    );
    const weekStart = this.calendar.weekStart(today);
    const weekSessions = (
      await this.sessions.findMany({
        where: { seat, from: weekStart, to: today },
      })
    ).map((session) => session.snapshot());
    const sessions = weekSessions.filter(
      (session) => session.performedOn === today,
    );
    return toTodayContract({
      date: today,
      sessions,
      routines: routines.map((routine) => ({
        ...routine,
        completedThisWeek: this.recap.completedThisWeek(
          routine.id,
          weekSessions,
        ),
      })),
    });
  }

  async listHistory(seat: number, input: { cursor?: string; limit?: number }) {
    const page = await this.historyRepo.findMany({
      where: {
        seat,
        cursor: input.cursor,
        limit: input.limit ?? 50,
      },
    });
    return {
      items: page.items.map((item) => toHistoryContract(item.snapshot())),
      ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
    };
  }

  async getFacts(
    seat: number,
    input: Input<"getWorkoutFacts">,
  ): Promise<WorkoutFacts> {
    switch (input.section) {
      case "exercises": {
        const { items } = await this.listExercises(
          { seat, key: "" },
          input.query,
        );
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
    const exercises = (await this.exercises.findMany({ where: {} })).map(
      (exercise) => exercise.snapshot(),
    );
    return this.stage(
      scope,
      this.configuration.previewSaveExercise(exercises, input),
    );
  }

  async saveRoutine(
    scope: WorkoutSessionScope,
    input: Input<"saveRoutine">,
  ): Promise<Preview> {
    const [exercises, routines] = await Promise.all([
      this.exercises
        .findMany({ where: {} })
        .then((rows) => rows.map((row) => row.snapshot())),
      this.routines
        .findMany({ where: { seat: scope.seat } })
        .then((rows) => rows.map((row) => row.snapshot())),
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
        (await this.preferences(scope.seat)).snapshot(),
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
          revision: expectedRevision,
          exercise: payload.exercise,
        });
        await this.unitOfWork.run(async (repos) => {
          await repos.exercises.save(
            entity,
            payload.isNew ? 0 : expectedRevision,
          );
          await repos.history.save(
            this.historyEntity(
              seat,
              "exercise",
              stamp,
              payload.historySummary,
              { exerciseId: entity.id },
            ),
          );
        });
        return;
      }
      case "saveRoutine": {
        const entity = WorkoutRoutineAggregate.create({
          seat,
          revision: expectedRevision,
          routine: {
            id: payload.id,
            name: payload.name,
            daysPerWeek: payload.daysPerWeek,
            groups: payload.groups,
          },
        });
        await this.unitOfWork.run(async (repos) => {
          for (const exercise of payload.newExercises) {
            await repos.exercises.save(
              WorkoutExerciseEntity.create({
                revision: 0,
                exercise,
              }),
              0,
            );
          }
          await repos.routines.save(
            entity,
            payload.isNew ? 0 : expectedRevision,
          );
          await repos.history.save(
            this.historyEntity(seat, "routine", stamp, payload.historySummary, {
              routineId: entity.id,
            }),
          );
        });
        return;
      }
      case "updatePreferences": {
        const preferences = WorkoutPreferencesEntity.create({
          seat,
          revision: expectedRevision,
          defaultRestSeconds: payload.defaultRestSeconds,
        });
        await this.unitOfWork.run(async (repos) => {
          await repos.preferences.save(preferences, expectedRevision);
          await repos.history.save(
            this.historyEntity(
              seat,
              "routine",
              stamp,
              payload.historySummary,
              {},
            ),
          );
        });
      }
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
      await this.sessions.findMany({
        where: { seat, routineId: routine.id },
      })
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
        error,
      );
    }
    const { stamp } = await this.clock(seat);
    const entity = WorkoutSuggestionEntity.create({
      seat,
      suggestion: {
        id: createUlid(),
        routineId: routine.id,
        sessionId: null,
        historySummary: history,
        suggestedExercises: groups,
        status: "pending",
        createdAt: stamp,
        expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      },
    });
    await this.unitOfWork.run(async (repos) => {
      await repos.suggestions.save(entity);
      await repos.history.save(
        this.historyEntity(
          seat,
          "suggestion",
          stamp,
          `Suggested volume for ${routine.name}`,
          { routineId: routine.id },
        ),
      );
    });
    return toSuggestionContract(
      entity.snapshot(),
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
    await this.assertCanStartToday(seat);
    const sessions = (
      await this.sessions.findMany({
        where: { seat, routineId: routine.id },
      })
    ).map((session) => session.snapshot());
    this.suggestionRules.assertReadyToStart(sessions);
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
    const suggestion = await this.requireSuggestionEntity(seat, input.id);
    this.suggestionRules.assertAcceptable(
      suggestion.snapshot(),
      new Date().toISOString(),
    );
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
    const started = await this.openSession(
      seat,
      routine,
      {
        suggestionId: suggestion.id,
        source: "suggestion",
        groups,
      },
      suggestion,
    );
    return started;
  }

  async discardSuggestion(seat: number, id: string) {
    const suggestion = await this.requireSuggestionEntity(seat, id);
    if (this.suggestionRules.shouldDiscard(suggestion.snapshot())) {
      await this.suggestionRepo.save(suggestion.discard());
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
    const exercises = (await this.exercises.findMany({ where: {} })).map(
      (exercise) => exercise.snapshot(),
    );
    const { groups, newExercises } = this.configuration.planSessionUpdate(
      seat,
      exercises,
      input.groups as PlannedGroupInput[],
    );
    const entity = WorkoutSessionAggregate.create({
      seat,
      revision: session.revision,
      session: this.sessionProps(session),
    }).withGroups(groups);
    await this.unitOfWork.run(async (repos) => {
      for (const exercise of newExercises) {
        await repos.exercises.save(exercise, 0);
      }
      await repos.sessions.save(entity, session.revision);
    });
    return this.getSession(seat, session.id);
  }

  async logSet(seat: number, input: ContractInput<"logSet">) {
    const session = await this.requireSessionAggregate(seat, input.sessionId);
    const planned = session.plannedExercise(input.groupId, input.exerciseId);
    const logged = this.effort.assertLog(planned.effortKind, input);
    const { stamp } = await this.clock(seat);
    const next = session.logSet({
      id: createUlid(),
      groupId: input.groupId,
      exerciseId: input.exerciseId,
      setKind: input.setKind,
      reps: logged.reps,
      holdSeconds: logged.holdSeconds,
      load: input.load,
      loadUnit: input.loadUnit,
      note: input.note ?? "",
      loggedAt: stamp,
      setIndex: input.setIndex,
    });
    await this.unitOfWork.run(async (repos) => {
      await repos.sessions.save(next, session.revision);
      await repos.history.save(
        this.historyEntity(seat, "set", stamp, `Logged ${input.setKind} set`, {
          sessionId: session.id,
          exerciseId: input.exerciseId,
        }),
      );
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

  async updateSet(seat: number, input: ContractInput<"updateSet">) {
    const sessions = await this.sessions.findMany({ where: { seat } });
    const session = sessions.find((row) =>
      row.logs.some((log) => log.id === input.logId && log.voidedAt === null),
    );
    if (!session) throw new WorkoutNotFoundError();
    const current = session.logs.find(
      (log) => log.id === input.logId && log.voidedAt === null,
    );
    if (!current) throw new WorkoutNotFoundError();
    const planned = session.plannedExercise(
      current.groupId,
      current.exerciseId,
    );
    const logged = this.effort.assertLog(planned.effortKind, input);
    const next = session.updateSet(input.logId, {
      reps: logged.reps,
      holdSeconds: logged.holdSeconds,
      load: input.load,
      loadUnit: input.loadUnit,
    });
    const { stamp } = await this.clock(seat);
    await this.unitOfWork.run(async (repos) => {
      await repos.sessions.save(next, session.revision);
      await repos.history.save(
        this.historyEntity(seat, "corrected", stamp, "Updated a set", {
          sessionId: session.id,
          exerciseId: current.exerciseId,
        }),
      );
    });
    const records =
      current.setKind === "working"
        ? await this.checkExerciseRecord(
            seat,
            session.id,
            current.exerciseId,
            stamp,
          )
        : [];
    return { session: await this.getSession(seat, session.id), records };
  }

  async reclassifySet(seat: number, input: ContractInput<"reclassifySet">) {
    const sessions = await this.sessions.findMany({ where: { seat } });
    const session = sessions.find((row) =>
      row.logs.some((log) => log.id === input.logId && log.voidedAt === null),
    );
    if (!session) throw new WorkoutNotFoundError();
    const next = session.reclassifySet(input.logId, input.setKind);
    const { stamp } = await this.clock(seat);
    await this.unitOfWork.run(async (repos) => {
      await repos.sessions.save(next, session.revision);
      await repos.history.save(
        this.historyEntity(seat, "corrected", stamp, "Reclassified a set", {
          sessionId: session.id,
        }),
      );
    });
    const exerciseId = session.logs.find(
      (log) => log.id === input.logId,
    )?.exerciseId;
    const records =
      input.setKind === "working" && exerciseId
        ? await this.checkExerciseRecord(seat, session.id, exerciseId, stamp)
        : [];
    return { session: await this.getSession(seat, session.id), records };
  }

  async finalizeSession(scope: WorkoutSessionScope, id: string) {
    const seat = scope.seat;
    const session = await this.requireSessionAggregate(seat, id);
    const { stamp } = await this.clock(seat);
    const entity = session.finalize(stamp);
    await this.unitOfWork.run(async (repos) => {
      await repos.sessions.save(entity, session.revision);
      await repos.history.save(
        this.historyEntity(
          seat,
          "session",
          stamp,
          `Finished ${session.routineName}`,
          {
            sessionId: session.id,
            routineId: session.routineId,
          },
        ),
      );
    });
    const records = await this.checkSessionRecord(seat, session.id, stamp);
    const preview = await this.learnRoutineLoads(scope, session.snapshot());
    return {
      recap: await this.getSessionRecap(seat, id),
      records,
      ...(preview ? { preview } : {}),
    };
  }

  async getSessionRecap(seat: number, id: string): Promise<SessionRecap> {
    const session = await this.requireSession(seat, id);
    WorkoutSessionAggregate.create({
      seat,
      revision: session.revision,
      session: this.sessionProps(session),
    }).assertFinalized();
    const prefs = await this.preferences(seat);
    const records = (
      await this.records.findMany({
        where: { seat, sessionId: id },
      })
    ).map((row) => row.snapshot());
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
        this.sessions
          .findMany({ where: { seat, from: start, to: end } })
          .then((rows) => rows.map((row) => row.snapshot())),
        this.activities
          .findMany({ where: { seat, from: start, to: end } })
          .then((rows) => rows.map((row) => row.snapshot())),
        this.records
          .findMany({ where: { seat } })
          .then((rows) => rows.map((row) => row.snapshot())),
        this.sessions
          .findMany({
            where: { seat, from: priorStart, to: priorEnd },
          })
          .then((rows) => rows.map((row) => row.snapshot())),
        this.activities
          .findMany({
            where: { seat, from: priorStart, to: priorEnd },
          })
          .then((rows) => rows.map((row) => row.snapshot())),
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

  async listHouseholdCalendar(
    viewerSeat: number,
    input: { from: string; to: string },
  ): Promise<HouseholdCalendar> {
    if (input.from > input.to) {
      throw new WorkoutRuleViolationError(
        "The calendar range must start on or before it ends.",
      );
    }
    if (this.calendar.addDays(input.from, 62) < input.to) {
      throw new WorkoutRuleViolationError(
        "Choose a calendar range of 62 days or fewer.",
      );
    }
    const members = await Promise.all(
      household.map(async ({ seat }) => {
        const settings = await this.getMemberSettings.execute(
          new GetMemberSettingsQuery({ seat }),
        );
        return {
          seat: seat as 1 | 2,
          displayName: settings.preferences.displayName,
        };
      }),
    );
    const names = new Map(
      members.map((member) => [member.seat, member.displayName]),
    );
    const entries: HouseholdCalendar["entries"] = [];
    for (const member of household) {
      const [sessions, activities] = await Promise.all([
        this.sessions.findMany({
          where: { seat: member.seat, from: input.from, to: input.to },
        }),
        this.activities.findMany({
          where: { seat: member.seat, from: input.from, to: input.to },
        }),
      ]);
      for (const session of sessions) {
        const snapshot = session.snapshot();
        if (snapshot.status !== "done") continue;
        entries.push({
          date: snapshot.performedOn,
          seat: member.seat,
          displayName: names.get(member.seat) ?? member.name,
          kind: "session",
          title: snapshot.routineName,
          sessionId: member.seat === viewerSeat ? snapshot.id : null,
          volume: this.volume.volume(snapshot.logs),
          durationSeconds: null,
        });
      }
      for (const activity of activities) {
        const snapshot = activity.snapshot();
        entries.push({
          date: snapshot.performedOn,
          seat: member.seat,
          displayName: names.get(member.seat) ?? member.name,
          kind: "activity",
          title: snapshot.name,
          sessionId: null,
          volume: null,
          durationSeconds: snapshot.durationSeconds,
        });
      }
    }
    entries.sort((left, right) =>
      left.date === right.date
        ? left.seat - right.seat
        : left.date.localeCompare(right.date),
    );
    return {
      from: input.from,
      to: input.to,
      members,
      entries,
    };
  }

  async listActivityNames(seat: number) {
    const rows = await this.activities.findMany({ where: { seat } });
    return { names: [...new Set(rows.map((row) => row.name))] };
  }

  async logActivity(seat: number, input: ContractInput<"logActivity">) {
    const { today, stamp } = await this.clock(seat);
    const entity = WorkoutActivityEntity.create({
      seat,
      activity: {
        id: createUlid(),
        name: input.name.trim(),
        performedOn: input.performedOn ?? today,
        durationSeconds: input.durationSeconds ?? null,
        metrics: input.metrics ?? null,
        note: input.note ?? null,
        createdAt: stamp,
      },
    });
    await this.unitOfWork.run(async (repos) => {
      await repos.activities.save(entity);
      await repos.history.save(
        this.historyEntity(seat, "activity", stamp, `Logged ${entity.name}`, {
          activityId: entity.id,
        }),
      );
    });
    return {
      id: entity.id,
      name: entity.name,
      performedOn: entity.performedOn,
    };
  }

  private async checkExerciseRecord(
    seat: number,
    sessionId: string,
    exerciseId: string,
    stamp: string,
  ): Promise<PersonalRecord[]> {
    const session = await this.requireSession(seat, sessionId);
    const existing = (await this.records.findMany({ where: { seat } })).map(
      (row) => row.snapshot(),
    );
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
      const entity = WorkoutPersonalRecordEntity.create({
        seat,
        record: {
          id: record.id,
          kind: record.kind,
          exerciseId: record.exerciseId,
          sessionId: record.sessionId,
          value: record.value,
          achievedAt: record.achievedAt,
        },
      });
      await this.unitOfWork.run(async (repos) => {
        await repos.records.save(entity);
        await repos.history.save(
          this.historyEntity(
            seat,
            "record",
            stamp,
            `New ${record.kind} record`,
            { sessionId, exerciseId: record.exerciseId },
          ),
        );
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
    const existing = (await this.records.findMany({ where: { seat } })).map(
      (row) => row.snapshot(),
    );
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
      const entity = WorkoutPersonalRecordEntity.create({
        seat,
        record: {
          id: record.id,
          kind: record.kind,
          exerciseId: record.exerciseId,
          sessionId: record.sessionId,
          value: record.value,
          achievedAt: record.achievedAt,
        },
      });
      await this.unitOfWork.run(async (repos) => {
        await repos.records.save(entity);
        await repos.history.save(
          this.historyEntity(
            seat,
            "record",
            stamp,
            "New session volume record",
            {
              sessionId,
            },
          ),
        );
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

  private preferences(seat: number) {
    return this.preferencesRepo.findOne({ where: { seat } });
  }

  private async assertCanStartToday(seat: number, today?: string) {
    const date = today ?? (await this.clock(seat)).today;
    const [todaySessions, active] = await Promise.all([
      this.sessions.findMany({ where: { seat, performedOn: date } }),
      this.sessions.findMany({ where: { seat, status: "in_progress" } }),
    ]);
    const sessions = [...todaySessions, ...active].map((session) =>
      session.snapshot(),
    );
    this.configuration.assertOneSessionPerDay(sessions, date);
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
    suggestion?: WorkoutSuggestionEntity,
  ): Promise<WorkoutSession> {
    const { today, stamp } = await this.clock(seat);
    await this.assertCanStartToday(seat, today);
    const entity = WorkoutSessionAggregate.create({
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
    await this.unitOfWork.run(async (repos) => {
      await repos.sessions.save(entity, 0);
      if (suggestion) {
        await repos.suggestions.save(suggestion.accept(entity.id));
      }
      await repos.history.save(
        this.historyEntity(seat, "session", stamp, `Started ${routine.name}`, {
          routineId: routine.id,
          sessionId: entity.id,
        }),
      );
    });
    return this.getSession(seat, entity.id);
  }

  private async learnRoutineLoads(
    scope: WorkoutSessionScope,
    session: WorkoutSessionRecord,
  ) {
    const seat = scope.seat;
    const routine = await this.requireRoutine(seat, session.routineId);
    const { changed, groups } = this.configuration.learnedRoutineLoads(
      routine,
      session,
    );
    if (!changed) return;
    WorkoutRoutineAggregate.create({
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
    const routine = await this.routines.findOne({ where: { seat, id } });
    if (!routine) throw new WorkoutNotFoundError("That routine was not found.");
    return routine.snapshot();
  }

  private async requireSession(seat: number, id: string) {
    return (await this.requireSessionAggregate(seat, id)).snapshot();
  }

  private async requireSessionAggregate(seat: number, id: string) {
    const session = await this.sessions.findOne({ where: { seat, id } });
    if (!session) throw new WorkoutNotFoundError("That session was not found.");
    return session;
  }

  private async requireSuggestion(seat: number, id: string) {
    return (await this.requireSuggestionEntity(seat, id)).snapshot();
  }

  private async requireSuggestionEntity(seat: number, id: string) {
    const suggestion = await this.suggestionRepo.findOne({
      where: { seat, id },
    });
    if (!suggestion) {
      throw new WorkoutNotFoundError("That suggestion was not found.");
    }
    return suggestion;
  }

  private async resolveRoutine(
    seat: number,
    input: ContractInput<"suggestProgression">,
  ) {
    this.suggestionRules.requireRoutineChoice(input);
    if (input.routineId) return this.requireRoutine(seat, input.routineId);
    if (input.name) {
      const routine = await this.routines.findOne({
        where: { seat, nameKey: nameKey(input.name) },
      });
      if (routine) return routine.snapshot();
    }
    throw new WorkoutNotFoundError("That routine was not found.");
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
    WorkoutSessionAggregate.create({
      seat,
      revision: session.revision,
      session: this.sessionProps(session),
    }).assertMutable();
  }

  private historyEntity(
    seat: number,
    kind: DomainHistoryKind,
    at: string,
    summary: string,
    ids: {
      exerciseId?: string | null;
      routineId?: string | null;
      sessionId?: string | null;
      activityId?: string | null;
    },
  ) {
    return WorkoutHistoryEntity.create({
      seat,
      event: {
        id: createUlid(),
        kind,
        at,
        summary,
        exerciseId: ids.exerciseId ?? null,
        routineId: ids.routineId ?? null,
        sessionId: ids.sessionId ?? null,
        activityId: ids.activityId ?? null,
      },
    });
  }
}
