import { WorkoutRuleViolationError } from "../errors/workout.error";
import type { DomainEffortKind } from "../types/workout.types";

export type EffortTarget = {
  readonly effortKind: DomainEffortKind;
  readonly untilFailure: boolean;
  readonly plannedReps: number | null;
  readonly plannedHoldSeconds: number | null;
};

export class WorkoutEffortDomainService {
  resolveTarget(input: {
    effortKind?: DomainEffortKind;
    untilFailure?: boolean;
    plannedReps?: number | null;
    plannedHoldSeconds?: number | null;
    fallback?: {
      effortKind: DomainEffortKind;
      defaultReps: number | null;
      defaultHoldSeconds: number | null;
    };
  }): EffortTarget {
    const effortKind =
      input.effortKind ??
      input.fallback?.effortKind ??
      (input.plannedHoldSeconds != null ? "hold" : "reps");
    const untilFailure = input.untilFailure ?? false;
    if (untilFailure) {
      return {
        effortKind,
        untilFailure: true,
        plannedReps: null,
        plannedHoldSeconds: null,
      };
    }
    if (effortKind === "hold") {
      const plannedHoldSeconds =
        input.plannedHoldSeconds ?? input.fallback?.defaultHoldSeconds ?? null;
      if (plannedHoldSeconds == null) {
        throw new WorkoutRuleViolationError(
          "A hold exercise needs planned hold seconds.",
        );
      }
      return {
        effortKind,
        untilFailure: false,
        plannedReps: null,
        plannedHoldSeconds,
      };
    }
    const plannedReps =
      input.plannedReps ?? input.fallback?.defaultReps ?? null;
    if (plannedReps == null) {
      throw new WorkoutRuleViolationError(
        "A reps exercise needs planned reps.",
      );
    }
    return {
      effortKind: "reps",
      untilFailure: false,
      plannedReps,
      plannedHoldSeconds: null,
    };
  }

  assertLog(
    effortKind: DomainEffortKind,
    input: { reps?: number; holdSeconds?: number },
  ): { reps: number | null; holdSeconds: number | null } {
    if (effortKind === "hold") {
      if (input.holdSeconds == null || input.reps != null) {
        throw new WorkoutRuleViolationError(
          "A hold exercise logs hold seconds.",
        );
      }
      return { reps: null, holdSeconds: input.holdSeconds };
    }
    if (input.reps == null || input.holdSeconds != null) {
      throw new WorkoutRuleViolationError("A reps exercise logs reps.");
    }
    return { reps: input.reps, holdSeconds: null };
  }

  count(log: { reps: number | null; holdSeconds: number | null }): number {
    return log.reps ?? log.holdSeconds ?? 0;
  }
}
