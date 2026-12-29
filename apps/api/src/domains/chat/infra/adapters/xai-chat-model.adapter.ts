import { Injectable } from "@nestjs/common";
import { createXai } from "@ai-sdk/xai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { generateText } from "ai";
import { ChatSearchError } from "../../domain/errors/chat.error";
import {
  ChatModelPort,
  type ChatSearchHit,
  type ChatSearchResult,
} from "../../domain/ports/chat-model.port";

export const grokModelId = "grok-4.7";
export const webSearchToolName = "web_search";

export function hasGrokKey(): boolean {
  return Boolean(process.env.XAI_API_KEY?.trim());
}

export function householdModel(): LanguageModelV4 {
  return createXai()(grokModelId);
}

@Injectable()
export class XaiChatModelAdapter extends ChatModelPort {
  private readonly model: LanguageModelV4;

  constructor(model: LanguageModelV4 = householdModel()) {
    super();
    this.model = model;
  }

  getModel(): LanguageModelV4 {
    return this.model;
  }

  isXaiProvider(): boolean {
    return this.model.provider.startsWith("xai");
  }

  isConfigured(): boolean {
    return !this.isXaiProvider() || hasGrokKey();
  }

  async search(query: string): Promise<ChatSearchResult> {
    if (
      !this.isXaiProvider() ||
      this.model.modelId !== grokModelId ||
      !hasGrokKey()
    ) {
      return { results: [] };
    }
    try {
      const result = await generateText({
        model: this.model,
        tools: {
          [webSearchToolName]: createXai().tools.webSearch(),
        },
        prompt: `Search the web for this query and stop: ${query}`,
        maxOutputTokens: 256,
      });
      const results: ChatSearchHit[] = [];
      for (const source of result.sources) {
        if (source.sourceType !== "url" || !source.url) continue;
        if (results.some((hit) => hit.url === source.url)) continue;
        results.push(
          source.title
            ? { url: source.url, title: source.title }
            : { url: source.url },
        );
        if (results.length === 12) break;
      }
      return { results };
    } catch (cause) {
      throw new ChatSearchError(cause);
    }
  }
}
