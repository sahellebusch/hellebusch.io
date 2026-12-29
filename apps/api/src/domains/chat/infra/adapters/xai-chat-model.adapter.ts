import { Injectable } from "@nestjs/common";
import { createXai } from "@ai-sdk/xai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import type { ToolSet } from "ai";
import { ChatModelPort } from "../../domain/ports/chat-model.port";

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

  // Provider-executed Grok search. This stays behind the port because wrapping
  // it as a local ChatTool drops the forecast details the model needs.
  searchTools(): ToolSet {
    if (!this.isXaiProvider()) return {};
    return {
      [webSearchToolName]: createXai().tools.webSearch(),
    };
  }
}
