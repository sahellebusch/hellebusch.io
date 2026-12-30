import test from "node:test";
import assert from "node:assert/strict";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import {
  buildWorkoutSuggestionPrompt,
  workoutSuggestionInstructions,
  XaiWorkoutSuggestionAdapter,
} from "../src/domains/workout/infra/adapters/xai-workout-suggestion.adapter";
import { WorkoutSuggestionFailedError } from "../src/domains/workout/domain/errors/workout.error";
import type { SuggestionModelInput } from "../src/domains/workout/domain/types/workout.types";

const exerciseId = "01ARZ3NDEKTSV4RRFFQ69G5FAV";

const input: SuggestionModelInput = {
  routineName: "Full body",
  current: [
    {
      kind: "straight",
      exercises: [
        {
          exerciseId,
          name: "Squat",
          plannedWarmupSets: 1,
          plannedSets: 3,
          plannedReps: 5,
          plannedHoldSeconds: null,
          plannedLoad: 135,
          loadUnit: "lb",
          effortKind: "reps",
          untilFailure: false,
          rationale: "Current routine plan",
        },
      ],
    },
  ],
  history: [
    {
      exerciseId,
      name: "Squat",
      lastWorkingSets: [
        { reps: 5, holdSeconds: null, load: 135, loadUnit: "lb" },
      ],
      lastVolume: 675,
    },
  ],
};

const validOutput = {
  groups: [
    {
      kind: "straight",
      exercises: [
        {
          exerciseId,
          name: "Squat",
          plannedWarmupSets: 1,
          plannedSets: 3,
          plannedReps: 5,
          plannedHoldSeconds: null,
          plannedLoad: 140,
          loadUnit: "lb",
          effortKind: "reps",
          untilFailure: false,
          rationale: "Last working sets hit 5 reps at 135 lb.",
        },
      ],
    },
  ],
};

function say(text: string): LanguageModelV4GenerateResult {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: "stop", raw: undefined },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
    warnings: [],
  };
}

test("suggestion prompt labels the routine, current plan, and history", () => {
  const prompt = buildWorkoutSuggestionPrompt(input);
  assert.match(prompt, /routineName:\nFull body/);
  assert.match(prompt, /currentPlan:/);
  assert.match(prompt, /"plannedLoad":135/);
  assert.match(prompt, /history:/);
  assert.match(prompt, /lastVolume is working-set volume only/);
  assert.match(
    workoutSuggestionInstructions,
    /A current plannedLoad of 0 means the routine has no saved load yet/,
  );
  assert.match(
    workoutSuggestionInstructions,
    /progress one lever only: load, then reps or hold seconds, then sets/,
  );
});

test("suggestion adapter parses structured volume output", async () => {
  const model = new MockLanguageModelV4({
    doGenerate: say(JSON.stringify(validOutput)),
  });
  const adapter = new XaiWorkoutSuggestionAdapter(model);
  const output = await adapter.suggest(input);
  assert.deepEqual(output, validOutput);
  assert.equal(model.doGenerateCalls.length, 1);
  assert.equal(model.doGenerateCalls[0]?.temperature, 0);
});

test("suggestion adapter retries once after a schema failure", async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [say("not json"), say(JSON.stringify(validOutput))],
  });
  const adapter = new XaiWorkoutSuggestionAdapter(model);
  const output = await adapter.suggest(input);
  assert.deepEqual(output, validOutput);
  assert.equal(model.doGenerateCalls.length, 2);
});

test("suggestion adapter fails after a second schema failure", async () => {
  const model = new MockLanguageModelV4({
    doGenerate: [say("not json"), say('{"groups":[]}')],
  });
  const adapter = new XaiWorkoutSuggestionAdapter(model);
  await assert.rejects(
    () => adapter.suggest(input),
    (error: unknown) =>
      error instanceof WorkoutSuggestionFailedError &&
      error.message ===
        "Could not generate workout suggestions. Nothing was started.",
  );
  assert.equal(model.doGenerateCalls.length, 2);
});

test("suggestion adapter requires a key for the xAI provider", async () => {
  const previous = process.env.XAI_API_KEY;
  delete process.env.XAI_API_KEY;
  try {
    const adapter = new XaiWorkoutSuggestionAdapter(
      new MockLanguageModelV4({
        provider: "xai",
        doGenerate: say(JSON.stringify(validOutput)),
      }),
    );
    assert.equal(adapter.isConfigured(), false);
    await assert.rejects(
      () => adapter.suggest(input),
      WorkoutSuggestionFailedError,
    );
  } finally {
    if (previous === undefined) delete process.env.XAI_API_KEY;
    else process.env.XAI_API_KEY = previous;
  }
});
