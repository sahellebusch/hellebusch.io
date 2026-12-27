import { Inject, Injectable } from "@nestjs/common";
import { MetadataScanner } from "@nestjs/core";
import { ORPCError } from "@orpc/nest";
import { dynamicTool, stepCountIs, ToolLoopAgent, type ToolSet } from "ai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { z } from "zod";
import {
  operations,
  type Reply,
  type Settings,
  type Preview,
} from "@house/contract";
import type { Session } from "./access";
import { hasGrokKey } from "./model";
import { SettingsService, toolMetadata, type ToolInfo } from "./settings";

export const CHAT_MODEL = Symbol("household.chat.model");

const fallback =
  "I couldn’t match that request. Try “Show my settings”, “Schedule Morning daily at 8 am” or “Use a 24-hour clock”.";
const instructions = `You manage the signed-in person's settings. Use exactly one function call, no prose.
For medical advice, accounts, credentials, ambiguous or unrelated requests do not call tools.
Send a minimal patch. Never include a field the user did not specify. No guessed dates or times.
Examples of function names and arguments:
"list my current preferences" -> getSettings {}
"shift Evening to 6 pm" -> saveCycle {"name":"Evening","times":["18:00"]}
"change Night to 5 days on and 2 days off" -> saveCycle {"name":"Night","window":{"on":5,"off":2}}
"schedule Dinner every 3 days at 5 pm" -> saveCycle {"name":"Dinner","pattern":{"every":3},"times":["17:00"]}
"schedule Lunch on Tuesday and Thursday at noon" -> saveCycle {"name":"Lunch","pattern":{"days":["Tue","Thu"]},"times":["12:00"]}
"stop the Evening schedule" -> endCycle {"name":"Evening"}
"disable missed dose reminders" -> updateReminders {"doseMissed":false}
"enable cycle ending reminders" -> updateReminders {"cycleEnding":true}
"use 12-hour time" -> updatePreferences {"clock":"12h"}
"save peptide Morning Blend 500 mcg" -> saveItem {"name":"Morning Blend","defaultAmount":500,"unit":"mcg"}
"save mix for Morning Blend 10 mg in 2 ml" -> saveMix {"item":"Morning Blend","vialMg":10,"diluentMl":2}
Use native tool calls, booleans for reminders, local HH:mm times and YYYY-MM-DD dates.
On and off counts never imply weekdays. For changes to an on/off cycle send only name and window.
Record only amounts the member typed. Never invent a dose.`;

// Don't let a model invent calendar dates. The original contract still
// validates the whole patch before the application service sees it.
function cycleToolInput(message: string) {
  const schema = operations.saveCycle["~orpc"].inputSchema!;
  const dates = message.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  if (!dates)
    return schema.omit({ start: true }).extend({
      end: z.null().optional().describe("Only to remove an end date."),
    });
  const supplied = z.enum(dates);
  return schema.extend({
    start: supplied.optional(),
    end: supplied.nullable().optional(),
  });
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(SettingsService) private settings: SettingsService,
    @Inject(CHAT_MODEL) private model: LanguageModelV4,
  ) {}

  tools(session: Session, message: string): ToolSet {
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
      const inputSchema =
        operation === "saveCycle"
          ? cycleToolInput(message)
          : schema.inputSchema!;
      tools[operation] = dynamicTool({
        description,
        inputSchema,
        execute: async (input) => {
          const args = schema.inputSchema!.parse(input);
          const result = await method.call(this.settings, session, args);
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
      /\b(should|recommend|advice|safe|dosage|how much|increase|decrease|prescribe|diagnose)\b/i.test(
        message,
      )
    )
      return {
        text: "I can record a schedule or mix you specify, but I can’t recommend doses or treatment.",
      };
    if (this.model.provider.startsWith("xai") && !hasGrokKey())
      return {
        text: "Chat needs the XAI_API_KEY secret. Nothing was saved.",
      };
    // Stage in isolation: malformed or parallel calls cannot replace a live preview.
    const scope: Session = { ...session, pending: undefined };
    const grok = this.model.provider.startsWith("xai");
    const agent = new ToolLoopAgent({
      model: this.model,
      instructions,
      tools: this.tools(scope, message),
      temperature: 0,
      maxOutputTokens: grok ? 1024 : 256,
      ...(grok
        ? {
            providerOptions: {
              xai: {
                parallelToolCalls: false,
                reasoningEffort: "low",
                store: false,
              },
            },
          }
        : {}),
      // Allow one schema correction, but never feed private results or
      // application errors back into the model.
      stopWhen: [
        stepCountIs(2),
        ({ steps }) => {
          const calls = steps.at(-1)!.toolCalls;
          return calls.length !== 1 || !calls[0].invalid;
        },
      ],
      maxRetries: 0,
    });
    const result = await agent
      .generate({
        prompt: message,
        abortSignal: AbortSignal.timeout(60000),
      })
      .catch(() => null);
    if (!result)
      return { text: "The assistant is unavailable. Nothing was saved." };
    const error = result.content.find((c) => c.type === "tool-error");
    if (error?.error instanceof ORPCError && error.error.code === "BAD_REQUEST")
      return { text: error.error.message };
    const tool = result.toolResults[0];
    if (result.toolCalls.length !== 1 || !tool || tool.providerExecuted)
      return { text: fallback };
    // Render only validated application output, never generated medical prose.
    if (tool.toolName === "getSettings")
      return {
        text: "Here are your current settings.",
        settings: tool.output as Settings,
      };
    const preview = tool.output as Preview;
    if (!scope.pending || scope.pending.id !== preview.id)
      return { text: fallback };
    session.pending = scope.pending;
    return {
      text: "Review this change before I save it.",
      preview,
    };
  }
}
