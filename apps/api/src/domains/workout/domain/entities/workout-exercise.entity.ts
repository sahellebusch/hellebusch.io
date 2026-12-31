import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutRevision,
  domainEffortKinds,
  domainEntityId,
  domainLoadUnits,
  domainWorkoutName,
  nameKey,
  type WorkoutExerciseRecord,
} from "../types/workout.types";

const exerciseSchema = z.strictObject({
  id: domainEntityId,
  name: domainWorkoutName,
  notes: z.string().trim().max(240),
  effortKind: z.enum(domainEffortKinds),
  defaultSets: z.number().int().min(1).max(20).nullable(),
  defaultReps: z.number().int().min(1).max(100).nullable(),
  defaultHoldSeconds: z.number().int().min(1).max(3600).nullable(),
  defaultLoad: z.number().min(0).max(10_000).nullable(),
  loadUnit: z.enum(domainLoadUnits).nullable(),
  restSeconds: z.number().int().min(15).max(600).nullable(),
});

export class WorkoutExerciseEntity {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly notes: string;
  readonly effortKind: "reps" | "hold";
  readonly defaultSets: number | null;
  readonly defaultReps: number | null;
  readonly defaultHoldSeconds: number | null;
  readonly defaultLoad: number | null;
  readonly loadUnit: "lb" | "kg" | null;
  readonly restSeconds: number | null;
  readonly revision: number;

  private constructor(props: {
    revision: number;
    exercise: z.infer<typeof exerciseSchema>;
  }) {
    this.id = props.exercise.id;
    this.name = props.exercise.name;
    this.nameKey = nameKey(props.exercise.name);
    this.notes = props.exercise.notes;
    this.effortKind = props.exercise.effortKind;
    this.defaultSets = props.exercise.defaultSets;
    this.defaultReps = props.exercise.defaultReps;
    this.defaultHoldSeconds = props.exercise.defaultHoldSeconds;
    this.defaultLoad = props.exercise.defaultLoad;
    this.loadUnit = props.exercise.loadUnit;
    this.restSeconds = props.exercise.restSeconds;
    this.revision = props.revision;
  }

  static create(props: {
    revision: number;
    exercise: unknown;
  }): WorkoutExerciseEntity {
    assertWorkoutRevision(props.revision);
    const parsed = exerciseSchema.safeParse(props.exercise);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid exercise.",
      );
    }
    return new WorkoutExerciseEntity({
      revision: props.revision,
      exercise: parsed.data,
    });
  }

  snapshot(): WorkoutExerciseRecord {
    return {
      id: this.id,
      name: this.name,
      nameKey: this.nameKey,
      notes: this.notes,
      effortKind: this.effortKind,
      defaultSets: this.defaultSets,
      defaultReps: this.defaultReps,
      defaultHoldSeconds: this.defaultHoldSeconds,
      defaultLoad: this.defaultLoad,
      loadUnit: this.loadUnit,
      restSeconds: this.restSeconds,
      revision: this.revision,
    };
  }
}
