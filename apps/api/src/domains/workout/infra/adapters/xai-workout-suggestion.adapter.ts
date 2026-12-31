import { Injectable } from "@nestjs/common";
import { createXai } from "@ai-sdk/xai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import {
  generateText,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
} from "ai";
import { z } from "zod";
import { WorkoutSuggestionFailedError } from "../../domain/errors/workout.error";
import { WorkoutSuggestionPort } from "../../domain/ports/workout-suggestion.port";
import {
  domainEffortKinds,
  domainEntityId,
  domainGroupKinds,
  domainLoadUnits,
  domainWorkoutName,
  type SuggestionModelInput,
  type SuggestionModelOutput,
} from "../../domain/types/workout.types";

export const workoutGrokModelId = "grok-4.7";

export function hasWorkoutGrokKey(): boolean {
  return Boolean(process.env.XAI_API_KEY?.trim());
}

export const workoutSuggestionInstructions = [
  "You suggest the next volume for one saved workout routine.",
  "",
  "You may change only:",
  "- plannedWarmupSets",
  "- plannedSets",
  '- plannedReps, only when untilFailure is false and effortKind is "reps"',
  '- plannedHoldSeconds, only when untilFailure is false and effortKind is "hold"',
  "- plannedLoad",
  "- rationale",
  "",
  "You must copy these fields exactly from the current plan:",
  "- group order and group kind",
  "- exercise order, exerciseId, name, loadUnit, effortKind, untilFailure",
  "",
  "Hard rules:",
  "- Return one group for every current group, in the same order.",
  "- Each group keeps the same exercises, in the same order.",
  "- Do not add, drop, rename, regroup, or substitute exercises.",
  "- Do not change effortKind or untilFailure.",
  "- If untilFailure is true, plannedReps and plannedHoldSeconds must both be null.",
  '- If effortKind is "reps" and untilFailure is false, plannedReps is an integer 1-100 and plannedHoldSeconds is null.',
  '- If effortKind is "hold" and untilFailure is false, plannedHoldSeconds is an integer 1-3600 and plannedReps is null.',
  "- plannedWarmupSets is an integer 0-10.",
  "- plannedSets is an integer 1-20.",
  "- plannedLoad is a number 0-10000. Keep the current loadUnit.",
  "- A current plannedLoad of 0 means the routine has no saved load yet.",
  "- Warm-up sets are not volume. Ignore them when judging last performance.",
  "- Use only working sets from history. Do not invent missing history.",
  "- If an exercise has no history, keep the current plan unless a saved load of 0 can be filled from nothing. In that case keep 0.",
  "- If last working sets met or beat the current target at the current load, progress one lever only: load, then reps or hold seconds, then sets.",
  "- If last working sets missed the target, keep or slightly reduce volume. Do not add load.",
  "- If last working sets used mixed loads, progress from the lowest completed working load.",
  "- Prefer small steps: +5 lb or +2.5 kg, +1 rep, +5 hold seconds, or +1 set.",
  "- rationale is one sentence, at most 240 characters, and cites the last working sets or says there is no history.",
  "- Do not include form cues, substitutions, rest changes, or coaching.",
].join("\n");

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
  rationale: z.string().max(240),
});

export const suggestionModelOutputSchema = z.strictObject({
  groups: z
    .array(
      z.strictObject({
        kind: z.enum(domainGroupKinds),
        exercises: z.array(suggestedExerciseSchema).min(1),
      }),
    )
    .min(1),
});

export function buildWorkoutSuggestionPrompt(
  input: SuggestionModelInput,
): string {
  return [
    "Suggest the next volume for this routine.",
    "",
    "routineName:",
    input.routineName,
    "",
    "currentPlan:",
    JSON.stringify(input.current),
    "",
    "history:",
    JSON.stringify(input.history),
    "",
    "historyNotes:",
    "- history is the last completed working sets for each exercise.",
    "- lastVolume is working-set volume only: (reps or holdSeconds) * load.",
    "- An exercise missing from history has no completed working sets yet.",
  ].join("\n");
}

function isSchemaFailure(error: unknown): boolean {
  return (
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error)
  );
}

@Injectable()
export class XaiWorkoutSuggestionAdapter extends WorkoutSuggestionPort {
  private readonly model: LanguageModelV4;

  constructor(model: LanguageModelV4 = createXai()(workoutGrokModelId)) {
    super();
    this.model = model;
  }

  isConfigured(): boolean {
    return !this.model.provider.startsWith("xai") || hasWorkoutGrokKey();
  }

  async suggest(input: SuggestionModelInput): Promise<SuggestionModelOutput> {
    if (!this.isConfigured()) {
      throw new WorkoutSuggestionFailedError();
    }
    try {
      return await this.generate(input);
    } catch (error) {
      if (!isSchemaFailure(error)) {
        throw this.failed(error);
      }
      try {
        return await this.generate(input);
      } catch (retryError) {
        throw this.failed(retryError);
      }
    }
  }

  private async generate(
    input: SuggestionModelInput,
  ): Promise<SuggestionModelOutput> {
    const result = await generateText({
      model: this.model,
      abortSignal: AbortSignal.timeout(90_000),
      maxRetries: 0,
      temperature: 0,
      instructions: workoutSuggestionInstructions,
      prompt: buildWorkoutSuggestionPrompt(input),
      output: Output.object({
        schema: suggestionModelOutputSchema,
        name: "workout_volume_suggestion",
        description:
          "Next volume for the saved routine. Keep the same groups and exercises.",
      }),
    });
    return suggestionModelOutputSchema.parse(result.output);
  }

  private failed(error: unknown): WorkoutSuggestionFailedError {
    if (error instanceof WorkoutSuggestionFailedError) return error;
    return new WorkoutSuggestionFailedError(
      "Could not generate workout suggestions. Nothing was started.",
      error,
    );
  }
}
