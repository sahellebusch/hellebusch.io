import { Inject, Injectable } from "@nestjs/common";
import { MetadataScanner } from "@nestjs/core";
import { ORPCError } from "@orpc/nest";
import { dynamicTool, generateText, stepCountIs, type ToolSet } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  operations,
  type Reply,
  type Settings,
  type Preview,
} from "@house/contract";
import type { Session } from "./access";
import { SettingsService, toolMetadata, type ToolInfo } from "./settings";
import { offlineModel } from "./local-model";

const fallback =
  "I couldn’t match that request. Try “Show my settings”, “Schedule Morning daily at 8 am” or “Use a 24-hour clock”.";
const system = `Route one explicit change to my schedule, reminder rules, or personal preferences, or read my settings.
Do not infer missing details or respond to medical, identity, authentication or secret requests.
Use at most one tool. For anything else return no tool calls.`;

@Injectable()
export class ChatService {
  constructor(@Inject(SettingsService) private settings: SettingsService) {}

  tools(session: Session): ToolSet {
    const tools: ToolSet = Object.create(null);
    const proto = SettingsService.prototype;
    const scanner = new MetadataScanner();
    for (const key of scanner.getAllMethodNames(proto)) {
      const method = Reflect.get(proto, key);
      const info: ToolInfo | undefined = Reflect.getOwnMetadata(
        toolMetadata,
        method,
      );
      if (!info) continue;
      const { operation, description } = info;
      const schema = operations[operation]["~orpc"];
      tools[operation] = dynamicTool({
        description,
        inputSchema: schema.inputSchema!,
        execute: async (input) => {
          const args = schema.inputSchema!.parse(input);
          const result = method.call(this.settings, session, args);
          return schema.outputSchema!.parse(result);
        },
      });
    }
    return tools;
  }

  async send(session: Session, message: string): Promise<Reply> {
    if (
      /\b(password|sign in|login|secret|token|account|api key|email|invite|member|spouse|wife|husband)\b|@/i.test(
        message,
      )
    )
      return {
        text: "I can only manage your own settings. Keep account details and secrets out of chat.",
      };
    if (
      /\b(should|recommend|advice|safe|dosage|how much|increase|decrease|prescribe|diagnose)\b|\d\s*(mg|mcg|ml|units)\b/i.test(
        message,
      )
    )
      return {
        text: "I can record a schedule you specify, but I can’t recommend doses or treatment.",
      };
    // Optional local inference. No remote API key, previous turns or household data.
    const model = process.env.OLLAMA_MODEL
      ? createOpenAICompatible({
          name: "ollama",
          baseURL: "http://127.0.0.1:11434/v1",
        })(process.env.OLLAMA_MODEL)
      : offlineModel;
    const result = await generateText({
      model,
      system,
      prompt: message,
      tools: this.tools(session),
      stopWhen: stepCountIs(1),
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (!result)
      return { text: "The local assistant is unavailable. Nothing was saved." };
    const error = result.content.find((c) => c.type === "tool-error");
    if (error?.error instanceof ORPCError && error.error.code === "BAD_REQUEST")
      return { text: error.error.message };
    const tool = result.toolResults[0];
    if (result.toolCalls.length !== 1 || !tool) return { text: fallback };
    // Render only validated application output, never generated medical prose.
    if (tool.toolName === "getSettings")
      return {
        text: "Here are your current settings.",
        settings: tool.output as Settings,
      };
    return {
      text: "Review this change before I save it.",
      preview: tool.output as Preview,
    };
  }
}
