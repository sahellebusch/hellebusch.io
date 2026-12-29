import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  domainEffortKinds,
  domainEntityId,
  domainGroupKinds,
  domainLoadUnits,
  domainSessionStatuses,
  domainSetKinds,
  domainSources,
  domainWorkoutName,
  type DomainEffortKind,
  type DomainGroupKind,
  type DomainLoadUnit,
  type DomainSessionStatus,
  type DomainSetKind,
  type DomainSource,
  type WorkoutSessionRecord,
} from "../types/workout.types";

const sessionExerciseSchema = z
  .strictObject({
    id: domainEntityId,
    exerciseId: domainEntityId,
    name: domainWorkoutName,
    sortOrder: z.number().int().min(0),
    plannedWarmupSets: z.number().int().min(0).max(10),
    plannedSets: z.number().int().min(1).max(20),
    plannedReps: z.number().int().min(1).max(100).nullable(),
    plannedHoldSeconds: z.number().int().min(1).max(3600).nullable(),
    plannedLoad: z.number().min(0).max(10_000).nullable(),
    loadUnit: z.enum(domainLoadUnits),
    restSeconds: z.number().int().min(15).max(600).nullable(),
    effortKind: z.enum(domainEffortKinds),
    untilFailure: z.boolean(),
    source: z.enum(domainSources),
  })
  .refine(
    (exercise) =>
      exercise.untilFailure
        ? exercise.plannedReps === null && exercise.plannedHoldSeconds === null
        : exercise.effortKind === "hold"
          ? exercise.plannedHoldSeconds !== null &&
            exercise.plannedReps === null
          : exercise.plannedReps !== null &&
            exercise.plannedHoldSeconds === null,
    "A fixed target needs reps or hold seconds. Until failure has neither.",
  );

const sessionGroupSchema = z
  .strictObject({
    id: domainEntityId,
    kind: z.enum(domainGroupKinds),
    sortOrder: z.number().int().min(0),
    source: z.enum(domainSources),
    exercises: z.array(sessionExerciseSchema).min(1).max(8),
  })
  .refine(
    (group) =>
      group.kind === "straight"
        ? group.exercises.length === 1
        : group.exercises.length >= 2,
    "A straight set has one exercise. A superset has two or more.",
  );

const setLogSchema = z
  .strictObject({
    id: domainEntityId,
    groupId: domainEntityId,
    exerciseId: domainEntityId,
    setIndex: z.number().int().min(0),
    setKind: z.enum(domainSetKinds),
    reps: z.number().int().min(0).max(200).nullable(),
    holdSeconds: z.number().int().min(1).max(3600).nullable(),
    load: z.number().min(0).max(10_000),
    loadUnit: z.enum(domainLoadUnits),
    note: z.string().max(240),
    loggedAt: z.string(),
    voidedAt: z.string().nullable(),
  })
  .refine(
    (log) =>
      (log.reps !== null && log.holdSeconds === null) ||
      (log.reps === null && log.holdSeconds !== null),
    "A set logs either reps or hold seconds.",
  );

const sessionSchema = z.strictObject({
  id: domainEntityId,
  routineId: domainEntityId,
  routineName: domainWorkoutName,
  performedOn: z.string(),
  status: z.enum(domainSessionStatuses),
  startedAt: z.string().nullable(),
  finalizedAt: z.string().nullable(),
  suggestionId: domainEntityId.nullable(),
  groups: z.array(sessionGroupSchema),
  logs: z.array(setLogSchema),
});

export class WorkoutSessionEntity {
  readonly id: string;
  readonly seat: number;
  readonly routineId: string;
  readonly routineName: string;
  readonly performedOn: string;
  readonly status: DomainSessionStatus;
  readonly startedAt: string | null;
  readonly finalizedAt: string | null;
  readonly suggestionId: string | null;
  readonly revision: number;
  readonly groups: readonly {
    readonly id: string;
    readonly kind: DomainGroupKind;
    readonly sortOrder: number;
    readonly source: DomainSource;
    readonly exercises: readonly {
      readonly id: string;
      readonly exerciseId: string;
      readonly name: string;
      readonly sortOrder: number;
      readonly plannedWarmupSets: number;
      readonly plannedSets: number;
      readonly plannedReps: number | null;
      readonly plannedHoldSeconds: number | null;
      readonly plannedLoad: number | null;
      readonly loadUnit: DomainLoadUnit;
      readonly restSeconds: number | null;
      readonly effortKind: DomainEffortKind;
      readonly untilFailure: boolean;
      readonly source: DomainSource;
    }[];
  }[];
  readonly logs: readonly {
    readonly id: string;
    readonly groupId: string;
    readonly exerciseId: string;
    readonly setIndex: number;
    readonly setKind: DomainSetKind;
    readonly reps: number | null;
    readonly holdSeconds: number | null;
    readonly load: number;
    readonly loadUnit: DomainLoadUnit;
    readonly note: string;
    readonly loggedAt: string;
    readonly voidedAt: string | null;
  }[];

  private constructor(props: {
    seat: number;
    revision: number;
    session: z.infer<typeof sessionSchema>;
  }) {
    this.id = props.session.id;
    this.seat = props.seat;
    this.routineId = props.session.routineId;
    this.routineName = props.session.routineName;
    this.performedOn = props.session.performedOn;
    this.status = props.session.status;
    this.startedAt = props.session.startedAt;
    this.finalizedAt = props.session.finalizedAt;
    this.suggestionId = props.session.suggestionId;
    this.revision = props.revision;
    this.groups = structuredClone(props.session.groups);
    this.logs = structuredClone(props.session.logs);
  }

  static create(props: {
    seat: number;
    revision: number;
    session: unknown;
  }): WorkoutSessionEntity {
    const parsed = sessionSchema.safeParse(props.session);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid session.",
      );
    }
    return new WorkoutSessionEntity({
      seat: props.seat,
      revision: props.revision,
      session: parsed.data,
    });
  }

  assertMutable(): void {
    if (this.status !== "in_progress" || this.finalizedAt) {
      throw new WorkoutRuleViolationError(
        "This session is frozen. Start a new workout to log more sets.",
      );
    }
  }

  snapshot(): WorkoutSessionRecord {
    return {
      id: this.id,
      seat: this.seat,
      routineId: this.routineId,
      routineName: this.routineName,
      performedOn: this.performedOn,
      status: this.status,
      startedAt: this.startedAt,
      finalizedAt: this.finalizedAt,
      suggestionId: this.suggestionId,
      revision: this.revision,
      groups: structuredClone(this.groups).map((group) => ({
        id: group.id,
        seat: this.seat,
        sessionId: this.id,
        sortOrder: group.sortOrder,
        kind: group.kind,
        source: group.source,
        revision: this.revision,
        exercises: group.exercises.map((exercise) => ({
          id: exercise.id,
          seat: this.seat,
          sessionId: this.id,
          groupId: group.id,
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
          revision: this.revision,
        })),
      })),
      logs: structuredClone(this.logs).map((log) => ({
        id: log.id,
        seat: this.seat,
        sessionId: this.id,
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
        correctsLogId: null,
        voidedAt: log.voidedAt,
      })),
    };
  }
}
