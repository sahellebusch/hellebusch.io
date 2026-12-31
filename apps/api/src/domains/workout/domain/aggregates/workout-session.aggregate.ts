import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutRevision,
  assertWorkoutSeat,
  domainEffortKinds,
  domainEntityId,
  domainGroupKinds,
  domainLoadUnits,
  domainSessionStatuses,
  domainSetKinds,
  domainSources,
  domainWorkoutName,
  type DomainSessionStatus,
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

export class WorkoutSessionAggregate {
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
  private readonly nestedGroups: z.infer<typeof sessionSchema>["groups"];
  private readonly nestedLogs: z.infer<typeof sessionSchema>["logs"];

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
    this.nestedGroups = structuredClone(props.session.groups);
    this.nestedLogs = structuredClone(props.session.logs);
  }

  get groups(): z.infer<typeof sessionSchema>["groups"] {
    return structuredClone(this.nestedGroups);
  }

  get logs(): z.infer<typeof sessionSchema>["logs"] {
    return structuredClone(this.nestedLogs);
  }

  static create(props: {
    seat: number;
    revision: number;
    session: unknown;
  }): WorkoutSessionAggregate {
    assertWorkoutSeat(props.seat);
    assertWorkoutRevision(props.revision);
    const parsed = sessionSchema.safeParse(props.session);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid session.",
      );
    }
    return new WorkoutSessionAggregate({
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

  assertFinalized(): void {
    if (this.status !== "done") {
      throw new WorkoutRuleViolationError("Recap is available after finalize.");
    }
  }

  nextSetIndex(exerciseId: string, setKind: "warmup" | "working"): number {
    const used = new Set(
      this.logs
        .filter(
          (log) =>
            log.exerciseId === exerciseId &&
            log.setKind === setKind &&
            log.voidedAt === null,
        )
        .map((log) => log.setIndex),
    );
    let index = 0;
    while (used.has(index)) index += 1;
    return index;
  }

  withGroups(
    groups: z.infer<typeof sessionSchema>["groups"],
  ): WorkoutSessionAggregate {
    const logs = this.logs.map((log) => {
      const nextGroup =
        groups.find((group) =>
          group.exercises.some(
            (exercise) => exercise.exerciseId === log.exerciseId,
          ),
        ) ?? groups[0];
      return nextGroup ? { ...log, groupId: nextGroup.id } : log;
    });
    return WorkoutSessionAggregate.create({
      seat: this.seat,
      revision: this.revision,
      session: {
        id: this.id,
        routineId: this.routineId,
        routineName: this.routineName,
        performedOn: this.performedOn,
        status: this.status,
        startedAt: this.startedAt,
        finalizedAt: this.finalizedAt,
        suggestionId: this.suggestionId,
        groups,
        logs,
      },
    });
  }

  logSet(input: {
    id: string;
    groupId: string;
    exerciseId: string;
    setKind: "warmup" | "working";
    reps: number | null;
    holdSeconds: number | null;
    load: number;
    loadUnit: "lb" | "kg";
    note: string;
    loggedAt: string;
    setIndex?: number;
  }): WorkoutSessionAggregate {
    this.assertMutable();
    this.plannedExercise(input.groupId, input.exerciseId);
    const setIndex =
      input.setIndex ?? this.nextSetIndex(input.exerciseId, input.setKind);
    if (
      this.logs.some(
        (log) =>
          log.exerciseId === input.exerciseId &&
          log.setKind === input.setKind &&
          log.setIndex === setIndex &&
          log.voidedAt === null,
      )
    ) {
      throw new WorkoutRuleViolationError("That set is already logged.");
    }
    return WorkoutSessionAggregate.create({
      seat: this.seat,
      revision: this.revision,
      session: {
        ...this.sessionState(),
        logs: [
          ...this.logs,
          {
            id: input.id,
            groupId: input.groupId,
            exerciseId: input.exerciseId,
            setIndex,
            setKind: input.setKind,
            reps: input.reps,
            holdSeconds: input.holdSeconds,
            load: input.load,
            loadUnit: input.loadUnit,
            note: input.note,
            loggedAt: input.loggedAt,
            voidedAt: null,
          },
        ],
      },
    });
  }

  updateSet(
    logId: string,
    input: {
      reps: number | null;
      holdSeconds: number | null;
      load: number;
      loadUnit: "lb" | "kg";
    },
  ): WorkoutSessionAggregate {
    this.assertMutable();
    const current = this.logs.find(
      (log) => log.id === logId && log.voidedAt === null,
    );
    if (!current) {
      throw new WorkoutRuleViolationError("That set was not found.");
    }
    this.plannedExercise(current.groupId, current.exerciseId);
    return WorkoutSessionAggregate.create({
      seat: this.seat,
      revision: this.revision,
      session: {
        ...this.sessionState(),
        logs: this.logs.map((log) =>
          log.id === logId
            ? {
                ...log,
                reps: input.reps,
                holdSeconds: input.holdSeconds,
                load: input.load,
                loadUnit: input.loadUnit,
              }
            : log,
        ),
      },
    });
  }

  reclassifySet(
    logId: string,
    setKind: "warmup" | "working",
  ): WorkoutSessionAggregate {
    this.assertMutable();
    const current = this.logs.find(
      (log) => log.id === logId && log.voidedAt === null,
    );
    if (!current) {
      throw new WorkoutRuleViolationError("That set was not found.");
    }
    return WorkoutSessionAggregate.create({
      seat: this.seat,
      revision: this.revision,
      session: {
        ...this.sessionState(),
        logs: this.logs.map((log) =>
          log.id === logId
            ? {
                ...log,
                setKind,
                setIndex: this.nextSetIndex(log.exerciseId, setKind),
              }
            : log,
        ),
      },
    });
  }

  finalize(finalizedAt: string): WorkoutSessionAggregate {
    this.assertMutable();
    return WorkoutSessionAggregate.create({
      seat: this.seat,
      revision: this.revision,
      session: {
        ...this.sessionState(),
        status: "done",
        finalizedAt,
      },
    });
  }

  plannedExercise(groupId: string, exerciseId: string) {
    const planned = this.groups
      .find((group) => group.id === groupId)
      ?.exercises.find((exercise) => exercise.exerciseId === exerciseId);
    if (!planned) {
      throw new WorkoutRuleViolationError(
        "That exercise is not on this session.",
      );
    }
    return planned;
  }

  private sessionState() {
    return {
      id: this.id,
      routineId: this.routineId,
      routineName: this.routineName,
      performedOn: this.performedOn,
      status: this.status,
      startedAt: this.startedAt,
      finalizedAt: this.finalizedAt,
      suggestionId: this.suggestionId,
      groups: this.groups,
      logs: this.logs,
    };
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
