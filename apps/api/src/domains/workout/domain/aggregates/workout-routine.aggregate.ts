import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutRevision,
  assertWorkoutSeat,
  domainEffortKinds,
  domainEntityId,
  domainGroupKinds,
  domainLoadUnits,
  domainWorkoutName,
  nameKey,
  type DomainEffortKind,
  type DomainGroupKind,
  type DomainLoadUnit,
  type WorkoutRoutineRecord,
} from "../types/workout.types";

const routineExerciseSchema = z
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

const routineGroupSchema = z
  .strictObject({
    id: domainEntityId,
    kind: z.enum(domainGroupKinds),
    sortOrder: z.number().int().min(0),
    exercises: z.array(routineExerciseSchema).min(1).max(8),
  })
  .refine(
    (group) =>
      group.kind === "straight"
        ? group.exercises.length === 1
        : group.exercises.length >= 2,
    "A straight set has one exercise. A superset has two or more.",
  );

const routineSchema = z.strictObject({
  id: domainEntityId,
  name: domainWorkoutName,
  daysPerWeek: z.number().int().min(1).max(7),
  groups: z.array(routineGroupSchema).min(1).max(20),
});

export class WorkoutRoutineAggregate {
  readonly id: string;
  readonly seat: number;
  readonly name: string;
  readonly nameKey: string;
  readonly daysPerWeek: number;
  readonly revision: number;
  private readonly nestedGroups: z.infer<typeof routineSchema>["groups"];

  private constructor(props: {
    seat: number;
    revision: number;
    routine: z.infer<typeof routineSchema>;
  }) {
    this.id = props.routine.id;
    this.seat = props.seat;
    this.name = props.routine.name;
    this.nameKey = nameKey(props.routine.name);
    this.daysPerWeek = props.routine.daysPerWeek;
    this.revision = props.revision;
    this.nestedGroups = structuredClone(props.routine.groups);
  }

  get groups(): z.infer<typeof routineSchema>["groups"] {
    return structuredClone(this.nestedGroups);
  }

  static create(props: {
    seat: number;
    revision: number;
    routine: unknown;
  }): WorkoutRoutineAggregate {
    assertWorkoutSeat(props.seat);
    assertWorkoutRevision(props.revision);
    const parsed = routineSchema.safeParse(props.routine);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid routine.",
      );
    }
    return new WorkoutRoutineAggregate({
      seat: props.seat,
      revision: props.revision,
      routine: parsed.data,
    });
  }

  snapshot(): WorkoutRoutineRecord {
    return {
      id: this.id,
      seat: this.seat,
      name: this.name,
      nameKey: this.nameKey,
      daysPerWeek: this.daysPerWeek,
      revision: this.revision,
      groups: structuredClone(this.groups).map((group) => ({
        id: group.id,
        seat: this.seat,
        routineId: this.id,
        sortOrder: group.sortOrder,
        kind: group.kind,
        revision: this.revision,
        exercises: group.exercises.map((exercise) => ({
          id: exercise.id,
          seat: this.seat,
          routineId: this.id,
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
          revision: this.revision,
        })),
      })),
    };
  }
}

export type RoutineGroupProps = {
  readonly id: string;
  readonly kind: DomainGroupKind;
  readonly sortOrder: number;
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
  }[];
};
