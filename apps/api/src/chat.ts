import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  dynamicTool,
  jsonSchema,
  stepCountIs,
  ToolChoiceViolationError,
  ToolLoopAgent,
  type ToolSet,
} from "ai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { z } from "zod";
import {
  operations,
  type Input,
  type Operation,
  type Preview,
  type Reply,
  type Settings,
} from "@house/contract";
import type { Session } from "./domains/identity/domain/entities/session.entity";
import {
  PromoteStagedPreviewCommand,
  PromoteStagedPreviewCommandHandler,
} from "./domains/member-state/application/cqrs/commands/promote-staged-preview.command";
import {
  StageMemberPreviewCommand,
  StageMemberPreviewCommandHandler,
} from "./domains/member-state/application/cqrs/commands/stage-member-preview.command";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "./domains/member-state/application/cqrs/queries/get-member-settings.query";
import type { PreviewableOperation } from "./domains/member-state/application/services/member-settings.service";
import { hasGrokKey } from "./model";
import { ValidationError } from "./shared/ddd/domain-error";

export const CHAT_MODEL = Symbol("household.chat.model");

const TOOL_DESCRIPTIONS: Record<Operation, string> = {
  getSettings: "Read my current schedules, reminder rules and preferences.",
  updatePreferences:
    "Preview changes to my display name, IANA time zone or 12h/24h clock. Omit unchanged fields.",
  updateReminders:
    "Preview toggles for my reminder rules. Omit unchanged rules. No push delivery.",
  saveCycle:
    "Preview my named schedule. New schedules require explicit local times (HH:mm); default daily starting today. Set pattern, dates or repeating on/off days only as requested. Null clears window or end.",
  endCycle: "Preview removal of my named schedule and its repeating cycle.",
  saveItem:
    "Preview a named peptide item with the default amount and unit the member entered. No dose advice.",
  saveMix:
    "Preview a reconstituted vial for a saved peptide: vial mg, diluent ml, optional beyond-use date the member entered. Arithmetic only.",
};

const fallback =
  "I couldn’t match that request. Try asking a question, or “Show my settings” and “Use a 24-hour clock”.";
const instructions = `You are the signed-in person's household assistant.
Answer ordinary questions in plain prose. Keep replies concise.
When the person wants to read or change their own settings, invoke exactly one provided tool and do not print a tool name or JSON.
Send a minimal settings patch. Never include a field the user did not specify. No guessed dates or times.
Use booleans for reminders, local HH:mm times, and YYYY-MM-DD dates.
On and off counts never imply weekdays. For changes to an on/off cycle send only name and window.
Record only amounts the member typed. Never invent a dose.
Do not give medical, dosing, or treatment advice. Do not ask for or repeat passwords, tokens, or other secrets.`;
const replyLimit = 4000;

type ChatTurn = { role: "user" | "assistant"; text: string };

function looksLikeToolPayload(text: string) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return false;
  return Object.keys(operations).some((name) => trimmed.includes(`"${name}"`));
}

function conversation(history: ChatTurn[] | undefined, message: string) {
  return [
    ...(history ?? []).map((turn) => ({
      role: turn.role,
      content: turn.text,
    })),
    { role: "user" as const, content: message },
  ];
}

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

// xAI rejects JSON Schema Unicode property escapes (`\p{L}`), which the
// household name contract uses. Keep that regex for execute-time validation
// and omit it from the schema Grok sees.
function withoutUnsupportedPatterns(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutUnsupportedPatterns);
  if (!value || typeof value !== "object") return value;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (
      key === "pattern" &&
      typeof child === "string" &&
      /\\[pP]\{/.test(child)
    )
      continue;
    next[key] = withoutUnsupportedPatterns(child);
  }
  return next;
}

export function chatInputSchema(schema: z.ZodType) {
  return jsonSchema(
    withoutUnsupportedPatterns(z.toJSONSchema(schema)) as Parameters<
      typeof jsonSchema
    >[0],
    {
      validate: (value) => {
        const parsed = schema.safeParse(value);
        return parsed.success
          ? { success: true, value: parsed.data }
          : { success: false, error: parsed.error };
      },
    },
  );
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(GetMemberSettingsQueryHandler)
    private readonly getMemberSettings: GetMemberSettingsQueryHandler,
    @Inject(StageMemberPreviewCommandHandler)
    private readonly stageMemberPreview: StageMemberPreviewCommandHandler,
    @Inject(PromoteStagedPreviewCommandHandler)
    private readonly promotePreview: PromoteStagedPreviewCommandHandler,
    @Inject(CHAT_MODEL) private readonly model: LanguageModelV4,
  ) {}

  tools(
    scope: Session | { readonly seat: number; readonly key: string },
    message: string,
  ): ToolSet {
    const tools: ToolSet = Object.create(null);
    for (const operation of Object.keys(operations) as Operation[]) {
      const description = TOOL_DESCRIPTIONS[operation];
      const schema = operations[operation]["~orpc"];
      const inputSchema =
        operation === "saveCycle"
          ? cycleToolInput(message)
          : schema.inputSchema!;
      tools[operation] = dynamicTool({
        description,
        inputSchema: chatInputSchema(inputSchema),
        execute: async (input) => {
          const args = schema.inputSchema!.parse(input);
          const result =
            operation === "getSettings"
              ? await this.getMemberSettings.execute(
                  new GetMemberSettingsQuery({ seat: scope.seat }),
                )
              : await this.stageMemberPreview.execute(
                  new StageMemberPreviewCommand({
                    seat: scope.seat,
                    sessionKey: scope.key,
                    operation: operation as PreviewableOperation,
                    input: args as Input<PreviewableOperation>,
                  }),
                );
          return schema.outputSchema!.parse(result);
        },
      });
    }
    return tools;
  }

  async send(
    session: Session,
    message: string,
    history?: ChatTurn[],
  ): Promise<Reply> {
    if (
      /\b(password|sign in|login|secret|token|account|api key|email|invite|member|spouse|wife|husband)\b|@/i.test(
        message,
      )
    )
      return {
        text: "Keep account details and secrets out of chat.",
      };
    if (
      /\b(dosage|prescribe|diagnose)\b|\b(what|which) doses?\b|\bshould I (take|inject)\b|\bhow much\b.{0,40}\b(take|inject|dose)\b/i.test(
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
    const stagingKey = randomUUID();
    try {
      const grok = this.model.provider.startsWith("xai");
      const tools = this.tools(
        { seat: session.seat, key: stagingKey },
        message,
      );
      const prompt = conversation(history, message);
      const generate = (toolChoice?: "required") =>
        new ToolLoopAgent({
          model: this.model,
          instructions,
          tools,
          temperature: grok ? 0.5 : 0,
          maxOutputTokens: grok ? 2048 : 512,
          ...(toolChoice ? { toolChoice } : {}),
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
              const calls = steps.at(-1)?.toolCalls ?? [];
              return calls.length !== 1 || !calls[0]?.invalid;
            },
          ],
          maxRetries: 0,
        }).generate({
          prompt,
          abortSignal: AbortSignal.timeout(60000),
        });
      let result = await generate().catch((error: unknown) => {
        if (grok) {
          const detail =
            error instanceof Error ? error.message : "unknown Grok error";
          console.warn(`Grok chat request failed: ${detail}`);
        }
        return null;
      });
      if (!result)
        return { text: "The assistant is unavailable. Nothing was saved." };
      // Grok sometimes prints a tool payload instead of calling the tool.
      // Retry that case with a required tool call; never parse the JSON ourselves.
      if (
        grok &&
        result.toolCalls.length === 0 &&
        looksLikeToolPayload(result.text)
      ) {
        result = await generate("required").catch((error: unknown) => {
          if (ToolChoiceViolationError.isInstance(error)) return result;
          const detail =
            error instanceof Error ? error.message : "unknown Grok error";
          console.warn(`Grok chat request failed: ${detail}`);
          return null;
        });
        if (!result)
          return { text: "The assistant is unavailable. Nothing was saved." };
      }
      const error = result.content.find((c) => c.type === "tool-error");
      if (error?.error instanceof ValidationError)
        return { text: error.error.message };
      const tool = result.toolResults[0];
      if (result.toolCalls.length === 0) {
        const text = result.text.trim().slice(0, replyLimit);
        if (!text || looksLikeToolPayload(text)) return { text: fallback };
        return { text };
      }
      if (result.toolCalls.length !== 1 || !tool || tool.providerExecuted)
        return { text: fallback };
      // Render only validated application output, never generated medical prose.
      if (tool.toolName === "getSettings")
        return {
          text: "Here are your current settings.",
          settings: tool.output as Settings,
        };
      const preview = tool.output as Preview;
      const promoted = this.promotePreview.execute(
        new PromoteStagedPreviewCommand({
          fromSessionKey: stagingKey,
          toSessionKey: session.key,
          previewId: preview.id,
        }),
      );
      if (!promoted) return { text: fallback };
      return {
        text: "Review this change before I save it.",
        preview,
      };
    } finally {
      this.promotePreview.discard(stagingKey);
    }
  }
}
