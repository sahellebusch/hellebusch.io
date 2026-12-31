import type {
  SuggestionModelInput,
  SuggestionModelOutput,
} from "../types/workout.types";

export abstract class WorkoutSuggestionPort {
  abstract isConfigured(): boolean;
  abstract suggest(input: SuggestionModelInput): Promise<SuggestionModelOutput>;
}
