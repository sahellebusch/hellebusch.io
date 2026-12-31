import { WorkoutRuleViolationError } from "../errors/workout.error";
import type {
  DomainGroupKind,
  DomainLoadUnit,
  OverloadHistoryExercise,
  SuggestedGroupRecord,
  SuggestionModelOutput,
  WorkoutRoutineRecord,
  WorkoutSessionRecord,
  WorkoutSuggestionRecord,
} from "../types/workout.types";
import { WorkoutEffortDomainService } from "./workout-effort.service";
import { WorkoutVolumeDomainService } from "./workout-volume.service";

const volume = new WorkoutVolumeDomainService();
const effort = new WorkoutEffortDomainService();

export class WorkoutSuggestionDomainService {
  assertReadyToStart(
    sessions: readonly Pick<WorkoutSessionRecord, "status">[],
  ): void {
    if (sessions.some((row) => row.status === "done")) {
      throw new WorkoutRuleViolationError(
        "Review volume suggestions before starting this routine.",
      );
    }
  }

  assertAcceptable(
    suggestion: Pick<WorkoutSuggestionRecord, "status" | "expiresAt">,
    now: string,
  ): void {
    if (suggestion.status !== "pending") {
      throw new WorkoutRuleViolationError(
        "That suggestion is no longer pending.",
      );
    }
    if (suggestion.expiresAt < now) {
      throw new WorkoutRuleViolationError("That suggestion expired.");
    }
  }

  shouldDiscard(suggestion: Pick<WorkoutSuggestionRecord, "status">): boolean {
    return suggestion.status === "pending";
  }

  requireRoutineChoice(input: { routineId?: string; name?: string }): void {
    if (!input.routineId && !input.name) {
      throw new WorkoutRuleViolationError("Choose a routine to start.");
    }
  }

  assembleHistory(
    sessions: readonly WorkoutSessionRecord[],
  ): OverloadHistoryExercise[] {
    const byExercise = new Map<string, OverloadHistoryExercise>();
    for (const session of sessions.filter((row) => row.status === "done")) {
      for (const group of session.groups) {
        for (const exercise of group.exercises) {
          const logs = session.logs.filter(
            (log) =>
              log.exerciseId === exercise.exerciseId &&
              log.setKind === "working" &&
              log.voidedAt === null,
          );
          if (logs.length === 0) continue;
          byExercise.set(exercise.exerciseId, {
            exerciseId: exercise.exerciseId,
            name: exercise.name,
            lastWorkingSets: logs.map((log) => ({
              reps: log.reps,
              holdSeconds: log.holdSeconds,
              load: log.load,
              loadUnit: log.loadUnit,
            })),
            lastVolume: volume.volume(logs),
          });
        }
      }
    }
    return [...byExercise.values()];
  }

  currentPlan(routine: WorkoutRoutineRecord): SuggestedGroupRecord[] {
    return routine.groups.map((group) => ({
      kind: group.kind,
      exercises: group.exercises.map((exercise) => ({
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        plannedWarmupSets: exercise.plannedWarmupSets,
        plannedSets: exercise.plannedSets,
        plannedReps: exercise.plannedReps,
        plannedHoldSeconds: exercise.plannedHoldSeconds,
        plannedLoad: exercise.plannedLoad ?? 0,
        loadUnit: exercise.loadUnit,
        effortKind: exercise.effortKind,
        untilFailure: exercise.untilFailure,
        rationale: "Current routine plan",
      })),
    }));
  }

  validateOutput(
    routine: WorkoutRoutineRecord,
    output: SuggestionModelOutput,
  ): SuggestedGroupRecord[] {
    if (!output.groups?.length) {
      throw new WorkoutRuleViolationError(
        "The suggestion did not include any exercises.",
      );
    }
    if (output.groups.length !== routine.groups.length) {
      throw new WorkoutRuleViolationError(
        "Suggestions must keep the current routine grouping.",
      );
    }
    return output.groups.map((group, groupIndex) => {
      const plannedGroup = routine.groups[groupIndex];
      const kind = group.kind as DomainGroupKind;
      if (kind !== "straight" && kind !== "superset") {
        throw new WorkoutRuleViolationError("Invalid group kind.");
      }
      if (kind !== plannedGroup.kind) {
        throw new WorkoutRuleViolationError(
          "Suggestions must keep the current routine grouping.",
        );
      }
      if (kind === "straight" && group.exercises.length !== 1) {
        throw new WorkoutRuleViolationError("A straight set has one exercise.");
      }
      if (kind === "superset" && group.exercises.length < 2) {
        throw new WorkoutRuleViolationError(
          "A superset has two or more exercises.",
        );
      }
      if (group.exercises.length !== plannedGroup.exercises.length) {
        throw new WorkoutRuleViolationError(
          "Suggestions must keep the current routine exercises.",
        );
      }
      return {
        kind,
        exercises: group.exercises.map((exercise, exerciseIndex) => {
          const planned = plannedGroup.exercises[exerciseIndex];
          if (exercise.exerciseId !== planned.exerciseId) {
            throw new WorkoutRuleViolationError(
              "Suggestions can only change volume for exercises already on the routine.",
            );
          }
          if (exercise.loadUnit !== planned.loadUnit) {
            throw new WorkoutRuleViolationError(
              "Suggestions must keep the current load unit.",
            );
          }
          const loadUnit = exercise.loadUnit as DomainLoadUnit;
          if (loadUnit !== "lb" && loadUnit !== "kg") {
            throw new WorkoutRuleViolationError("Load unit must be lb or kg.");
          }
          if (
            !Number.isInteger(exercise.plannedSets) ||
            exercise.plannedSets < 1 ||
            exercise.plannedLoad < 0
          ) {
            throw new WorkoutRuleViolationError(
              "Suggestion volume must use whole sets and a valid load.",
            );
          }
          if (
            exercise.untilFailure !== planned.untilFailure ||
            exercise.effortKind !== planned.effortKind
          ) {
            throw new WorkoutRuleViolationError(
              "Suggestions cannot change effort kind or until-failure targets.",
            );
          }
          if (planned.untilFailure) {
            if (
              exercise.plannedReps != null ||
              exercise.plannedHoldSeconds != null
            ) {
              throw new WorkoutRuleViolationError(
                "Until-failure work cannot invent a target count.",
              );
            }
          } else if (planned.effortKind === "hold") {
            if (
              !Number.isInteger(exercise.plannedHoldSeconds) ||
              (exercise.plannedHoldSeconds ?? 0) < 1 ||
              exercise.plannedReps != null
            ) {
              throw new WorkoutRuleViolationError(
                "Suggestion volume must use whole hold seconds.",
              );
            }
          } else if (
            !Number.isInteger(exercise.plannedReps) ||
            (exercise.plannedReps ?? 0) < 1 ||
            exercise.plannedHoldSeconds != null
          ) {
            throw new WorkoutRuleViolationError(
              "Suggestion volume must use whole sets and reps.",
            );
          }
          const target = effort.resolveTarget({
            effortKind: planned.effortKind,
            untilFailure: planned.untilFailure,
            plannedReps: exercise.plannedReps,
            plannedHoldSeconds: exercise.plannedHoldSeconds,
          });
          return {
            exerciseId: planned.exerciseId,
            name: planned.name,
            plannedWarmupSets: Math.max(
              0,
              Math.floor(exercise.plannedWarmupSets ?? 0),
            ),
            plannedSets: exercise.plannedSets,
            plannedReps: target.plannedReps,
            plannedHoldSeconds: target.plannedHoldSeconds,
            plannedLoad: exercise.plannedLoad,
            loadUnit,
            effortKind: target.effortKind,
            untilFailure: target.untilFailure,
            rationale: String(exercise.rationale ?? "").slice(0, 240),
          };
        }),
      };
    });
  }
}
