import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  stepCountIs,
  ToolChoiceViolationError,
  ToolLoopAgent,
  type ToolSet,
} from "ai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import type { Preview, Reply, Settings } from "@house/contract";
import { ValidationError } from "../../../../shared/ddd/domain-error";
import type { Session } from "../../../identity/domain/entities/session.entity";
import {
  PromoteStagedPreviewCommand,
  PromoteStagedPreviewCommandHandler,
} from "../../../previews/application/cqrs/commands/promote-staged-preview.command";
import { ChatModelPort } from "../../domain/ports/chat-model.port";
import { ChatGuardrailsDomainService } from "../../domain/services/chat-guardrails.service";
import { HealthTool } from "../tools/health.tool";
import { SettingsTool } from "../tools/settings.tool";

const FALLBACK_REPLY =
  "I couldn’t match that request. Try asking a question, or “Show my settings” and “Use a 24-hour clock”.";

const SYSTEM_INSTRUCTIONS = `You are the signed-in person's household assistant.
Answer ordinary questions in plain prose. Keep replies concise.
When the person wants to read or change their own settings or schedules, invoke exactly one provided tool and do not print a tool name or JSON.
Send a minimal patch. Never include a field the user did not specify. No guessed dates or times.
Use booleans for reminders, local HH:mm times, and YYYY-MM-DD dates.
On and off counts never imply weekdays. For changes to an on/off cycle send only name and window.
Record only amounts the member typed. Never invent a dose.
Do not give medical, dosing, or treatment advice. Do not ask for or repeat passwords, tokens, or other secrets.`;

export type ChatTurn = { role: "user" | "assistant"; text: string };

@Injectable()
export class HouseholdChatService {
  constructor(
    @Inject(SettingsTool)
    private readonly settingsTools: SettingsTool,
    @Inject(HealthTool)
    private readonly healthTools: HealthTool,
    @Inject(PromoteStagedPreviewCommandHandler)
    private readonly promotePreview: PromoteStagedPreviewCommandHandler,
    @Inject(ChatGuardrailsDomainService)
    private readonly guardrails: ChatGuardrailsDomainService,
    @Inject(ChatModelPort)
    private readonly modelPort: ChatModelPort,
  ) {}

  tools(
    scope: Session | { readonly seat: number; readonly key: string },
    message: string,
  ): ToolSet {
    const tools: ToolSet = Object.create(null);
    Object.assign(
      tools,
      this.settingsTools.buildToolSet(scope),
      this.healthTools.buildToolSet(scope, message),
    );
    return tools;
  }

  async send(
    session: Session,
    message: string,
    history?: ChatTurn[],
  ): Promise<Reply> {
    const blocked = this.guardrails.checkBlockedPrompt(message);
    if (blocked) {
      return { text: blocked };
    }
    if (!this.modelPort.isConfigured()) {
      return {
        text: "Chat needs the XAI_API_KEY secret. Nothing was saved.",
      };
    }

    // Stage in isolation: malformed or parallel calls cannot replace a live preview.
    const stagingKey = randomUUID();
    try {
      const model = this.modelPort.getModel() as LanguageModelV4;
      const grok = this.modelPort.isXaiProvider();
      const tools = this.tools(
        { seat: session.seat, key: stagingKey },
        message,
      );
      const prompt = this.buildConversation(history, message);

      const generate = (toolChoice?: "required") =>
        new ToolLoopAgent({
          model,
          instructions: SYSTEM_INSTRUCTIONS,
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
      if (!result) {
        return { text: "The assistant is unavailable. Nothing was saved." };
      }

      // Grok sometimes prints a tool payload instead of calling the tool.
      // Retry that case with a required tool call; never parse the JSON ourselves.
      if (
        grok &&
        result.toolCalls.length === 0 &&
        this.guardrails.looksLikeToolPayload(result.text)
      ) {
        result = await generate("required").catch((error: unknown) => {
          if (ToolChoiceViolationError.isInstance(error)) return result;
          const detail =
            error instanceof Error ? error.message : "unknown Grok error";
          console.warn(`Grok chat request failed: ${detail}`);
          return null;
        });
        if (!result) {
          return { text: "The assistant is unavailable. Nothing was saved." };
        }
      }

      const error = result.content.find((item) => item.type === "tool-error");
      if (error?.error instanceof ValidationError) {
        return { text: error.error.message };
      }

      const tool = result.toolResults[0];
      if (result.toolCalls.length === 0) {
        return {
          text: this.guardrails.formatPlainReply(result.text, FALLBACK_REPLY),
        };
      }
      if (result.toolCalls.length !== 1 || !tool || tool.providerExecuted) {
        return { text: FALLBACK_REPLY };
      }

      // Render only validated application output, never generated medical prose.
      if (tool.toolName === "getSettings") {
        return {
          text: "Here are your current settings.",
          settings: tool.output as Settings,
        };
      }

      const preview = tool.output as Preview;
      const promoted = this.promotePreview.execute(
        new PromoteStagedPreviewCommand({
          fromSessionKey: stagingKey,
          toSessionKey: session.key,
          previewId: preview.id,
        }),
      );
      if (!promoted) {
        return { text: FALLBACK_REPLY };
      }
      return {
        text: "Review this change before I save it.",
        preview,
      };
    } finally {
      this.promotePreview.discard(stagingKey);
    }
  }

  private buildConversation(history: ChatTurn[] | undefined, message: string) {
    return [
      ...(history ?? []).map((turn) => ({
        role: turn.role,
        content: turn.text,
      })),
      { role: "user" as const, content: message },
    ];
  }
}
