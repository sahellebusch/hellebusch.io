import { WorkoutSuggestionPort } from "../../src/domains/workout/domain/ports/workout-suggestion.port";
import type {
  SuggestionModelInput,
  SuggestionModelOutput,
} from "../../src/domains/workout/domain/types/workout.types";

export class MockWorkoutSuggestionAdapter extends WorkoutSuggestionPort {
  configured = true;
  fail = false;
  lastInput?: SuggestionModelInput;

  isConfigured(): boolean {
    return this.configured;
  }

  async suggest(input: SuggestionModelInput): Promise<SuggestionModelOutput> {
    this.lastInput = input;
    if (this.fail || !this.configured) {
      throw new Error("suggestion failed");
    }
    return {
      groups: input.current.map((group) => ({
        kind: group.kind,
        exercises: group.exercises.map((exercise) => {
          const last = input.history
            .find((row) => row.exerciseId === exercise.exerciseId)
            ?.lastWorkingSets.at(-1);
          return {
            ...exercise,
            plannedLoad: last ? last.load + 5 : exercise.plannedLoad,
            rationale: last
              ? "Add a little load from the last working sets."
              : "Use the current routine plan.",
          };
        }),
      })),
    };
  }
}
