import { createXai } from "@ai-sdk/xai";
import type { LanguageModelV4 } from "@ai-sdk/provider";

export const grokModelId = "grok-4.7";

export function hasGrokKey() {
  return Boolean(process.env.XAI_API_KEY?.trim());
}

export function householdModel(): LanguageModelV4 {
  return createXai()(grokModelId);
}
