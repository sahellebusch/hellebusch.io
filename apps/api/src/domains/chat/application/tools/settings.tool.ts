import { Inject, Injectable } from "@nestjs/common";
import { dynamicTool, jsonSchema, type ToolSet } from "ai";
import { z } from "zod";
import {
  settingsOperations,
  type Input,
  type SettingsOperation,
} from "@house/contract";
import type { Session } from "../../../identity/domain/entities/session.entity";
import {
  StageSettingsPreviewCommand,
  StageSettingsPreviewCommandHandler,
} from "../../../settings/application/cqrs/commands/stage-settings-preview.command";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "../../../settings/application/cqrs/queries/get-member-settings.query";
import type { PreviewableSettingsOperation } from "../../../settings/application/services/member-settings.service";

const SETTINGS_TOOL_DESCRIPTIONS: Record<SettingsOperation, string> = {
  getSettings: "Read my current reminder rules and preferences.",
  updatePreferences:
    "Preview changes to my display name, IANA time zone or 12h/24h clock. Omit unchanged fields.",
  updateReminders:
    "Preview toggles for my reminder rules. Omit unchanged rules. No push delivery.",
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
export class SettingsTool {
  constructor(
    @Inject(GetMemberSettingsQueryHandler)
    private readonly getMemberSettings: GetMemberSettingsQueryHandler,
    @Inject(StageSettingsPreviewCommandHandler)
    private readonly stageSettingsPreview: StageSettingsPreviewCommandHandler,
  ) {}

  buildToolSet(
    scope: Session | { readonly seat: number; readonly key: string },
  ): ToolSet {
    const tools: ToolSet = Object.create(null);
    for (const operation of Object.keys(
      settingsOperations,
    ) as SettingsOperation[]) {
      const schema = settingsOperations[operation]["~orpc"];
      tools[operation] = dynamicTool({
        description: SETTINGS_TOOL_DESCRIPTIONS[operation],
        inputSchema: chatInputSchema(schema.inputSchema!),
        execute: async (input) => {
          const args = schema.inputSchema!.parse(input);
          const result =
            operation === "getSettings"
              ? await this.getMemberSettings.execute(
                  new GetMemberSettingsQuery({ seat: scope.seat }),
                )
              : await this.stageSettingsPreview.execute(
                  new StageSettingsPreviewCommand({
                    seat: scope.seat,
                    sessionKey: scope.key,
                    operation: operation as PreviewableSettingsOperation,
                    input: args as Input<PreviewableSettingsOperation>,
                  }),
                );
          return schema.outputSchema!.parse(result);
        },
      });
    }
    return tools;
  }
}
