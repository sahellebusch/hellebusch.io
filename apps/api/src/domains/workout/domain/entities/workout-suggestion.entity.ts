import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutSeat,
  domainEffortKinds,
  domainEntityId,
  domainGroupKinds,
  domainLoadUnits,
  domainWorkoutName,
  type WorkoutSuggestionRecord,
} from "../types/workout.types";

const suggestedExerciseSchema = z.strictObject({
  exerciseId: domainEntityId,
  name: domainWorkoutName,
  plannedWarmupSets: z.number().int().min(0).max(10),
  plannedSets: z.number().int().min(1).max(20),
  plannedReps: z.number().int().min(1).max(100).nullable(),
  plannedHoldSeconds: z.number().int().min(1).max(3600).nullable(),
  plannedLoad: z.number().min(0).max(10_000),
  loadUnit: z.enum(domainLoadUnits),
  effortKind: z.enum(domainEffortKinds),
  untilFailure: z.boolean(),
  rationale: z.string(),
});

const suggestionSchema = z.strictObject({
  id: domainEntityId,
  routineId: domainEntityId,
  sessionId: domainEntityId.nullable(),
  historySummary: z.unknown(),
  suggestedExercises: z.array(
    z.strictObject({
      kind: z.enum(domainGroupKinds),
      exercises: z.array(suggestedExerciseSchema).min(1),
    }),
  ),
  status: z.enum(["pending", "accepted", "discarded", "failed"]),
  createdAt: z.string().min(1),
  expiresAt: z.string().min(1),
});

export class WorkoutSuggestionEntity {
  readonly id: string;
  readonly seat: number;
  readonly routineId: string;
  readonly sessionId: string | null;
  readonly status: WorkoutSuggestionRecord["status"];
  readonly createdAt: string;
  readonly expiresAt: string;
  private readonly storedHistorySummary: unknown;
  private readonly storedSuggestedExercises: WorkoutSuggestionRecord["suggestedExercises"];

  private constructor(props: WorkoutSuggestionRecord) {
    this.id = props.id;
    this.seat = props.seat;
    this.routineId = props.routineId;
    this.sessionId = props.sessionId;
    this.storedHistorySummary = structuredClone(props.historySummary);
    this.storedSuggestedExercises = structuredClone(props.suggestedExercises);
    this.status = props.status;
    this.createdAt = props.createdAt;
    this.expiresAt = props.expiresAt;
  }

  get historySummary(): unknown {
    return structuredClone(this.storedHistorySummary);
  }

  get suggestedExercises(): WorkoutSuggestionRecord["suggestedExercises"] {
    return structuredClone(this.storedSuggestedExercises);
  }

  static create(props: {
    seat: number;
    suggestion: unknown;
  }): WorkoutSuggestionEntity {
    assertWorkoutSeat(props.seat);
    const parsed = suggestionSchema.safeParse(props.suggestion);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid workout suggestion.",
      );
    }
    return new WorkoutSuggestionEntity({
      seat: props.seat,
      ...parsed.data,
    });
  }

  accept(sessionId: string): WorkoutSuggestionEntity {
    const { seat: _, ...suggestion } = this.snapshot();
    return WorkoutSuggestionEntity.create({
      seat: this.seat,
      suggestion: {
        ...suggestion,
        status: "accepted",
        sessionId,
      },
    });
  }

  discard(): WorkoutSuggestionEntity {
    const { seat: _, ...suggestion } = this.snapshot();
    return WorkoutSuggestionEntity.create({
      seat: this.seat,
      suggestion: {
        ...suggestion,
        status: "discarded",
      },
    });
  }

  snapshot(): WorkoutSuggestionRecord {
    return {
      id: this.id,
      seat: this.seat,
      routineId: this.routineId,
      sessionId: this.sessionId,
      historySummary: this.historySummary,
      suggestedExercises: this.suggestedExercises,
      status: this.status,
      createdAt: this.createdAt,
      expiresAt: this.expiresAt,
    };
  }
}
