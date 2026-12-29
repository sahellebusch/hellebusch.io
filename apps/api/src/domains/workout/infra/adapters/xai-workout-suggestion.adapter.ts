import { Injectable } from "@nestjs/common";
import { createXai } from "@ai-sdk/xai";
import { generateText } from "ai";
import { WorkoutSuggestionFailedError } from "../../domain/errors/workout.error";
import { WorkoutSuggestionPort } from "../../domain/ports/workout-suggestion.port";
import type {
  SuggestionModelInput,
  SuggestionModelOutput,
} from "../../domain/types/workout.types";

export const workoutGrokModelId = "grok-4.7";

export function hasWorkoutGrokKey(): boolean {
  return Boolean(process.env.XAI_API_KEY?.trim());
}

@Injectable()
export class XaiWorkoutSuggestionAdapter extends WorkoutSuggestionPort {
  isConfigured(): boolean {
    return hasWorkoutGrokKey();
  }

  async suggest(input: SuggestionModelInput): Promise<SuggestionModelOutput> {
    if (!this.isConfigured()) {
      throw new WorkoutSuggestionFailedError();
    }
    try {
      const result = await generateText({
        model: createXai()(workoutGrokModelId),
        abortSignal: AbortSignal.timeout(90_000),
        maxRetries: 0,
        prompt: [
          "Return only JSON for progressive overload volume suggestions.",
          "Do not include form cues, substitutions, or coaching.",
          "Keep the same exercises and grouping. Change only warmup sets, working sets, a fixed reps or hold target, and load.",
          "Do not change effortKind or untilFailure. Until-failure work keeps plannedReps and plannedHoldSeconds null.",
          "Warm-up sets are excluded from volume history.",
          JSON.stringify(input),
          'Schema: {"groups":[{"kind":"straight"|"superset","exercises":[{"exerciseId":"","name":"","plannedWarmupSets":0,"plannedSets":3,"plannedReps":8,"plannedHoldSeconds":null,"plannedLoad":100,"loadUnit":"lb","effortKind":"reps","untilFailure":false,"rationale":""}]}]}',
        ].join("\n"),
      });
      const text = result.text.trim().replace(/^```json\s*|\s*```$/g, "");
      return JSON.parse(text) as SuggestionModelOutput;
    } catch (error) {
      if (error instanceof WorkoutSuggestionFailedError) throw error;
      throw new WorkoutSuggestionFailedError(
        "Could not generate workout suggestions. Nothing was started.",
        error,
      );
    }
  }
}
