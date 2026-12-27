import { Inject, Injectable } from "@nestjs/common";
import { dynamicTool, jsonSchema, type ToolSet } from "ai";
import { z } from "zod";
import { operations, type Input, type Operation } from "@house/contract";
import type { Session } from "../../../identity/domain/entities/session.entity";
import {
  StageMemberPreviewCommand,
  StageMemberPreviewCommandHandler,
} from "../../../member-state/application/cqrs/commands/stage-member-preview.command";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "../../../member-state/application/cqrs/queries/get-member-settings.query";
import type { PreviewableOperation } from "../../../member-state/application/services/member-settings.service";
import { ChatGuardrailsDomainService } from "../../domain/services/chat-guardrails.service";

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
    ) {
      continue;
    }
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
export class MemberSettingsTool {
  constructor(
    @Inject(GetMemberSettingsQueryHandler)
    private readonly getMemberSettings: GetMemberSettingsQueryHandler,
    @Inject(StageMemberPreviewCommandHandler)
    private readonly stageMemberPreview: StageMemberPreviewCommandHandler,
    @Inject(ChatGuardrailsDomainService)
    private readonly guardrails: ChatGuardrailsDomainService,
  ) {}

  buildToolSet(
    scope: Session | { readonly seat: number; readonly key: string },
    message: string,
  ): ToolSet {
    const tools: ToolSet = Object.create(null);
    for (const operation of Object.keys(operations) as Operation[]) {
      const description = TOOL_DESCRIPTIONS[operation];
      const schema = operations[operation]["~orpc"];
      const inputSchema =
        operation === "saveCycle"
          ? this.cycleToolInput(message)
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

  // Don't let a model invent calendar dates. The original contract still
  // validates the whole patch before the application service sees it.
  private cycleToolInput(message: string) {
    const schema = operations.saveCycle["~orpc"].inputSchema!;
    const dates = this.guardrails.extractExplicitDates(message);
    if (!dates) {
      return schema.omit({ start: true }).extend({
        end: z.null().optional().describe("Only to remove an end date."),
      });
    }
    const supplied = z.enum(dates);
    return schema.extend({
      start: supplied.optional(),
      end: supplied.nullable().optional(),
    });
  }
}
