import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import {
  settingsOperations,
  type Input,
  type SettingsOperation,
} from "@house/contract";
import {
  StageSettingsPreviewCommand,
  StageSettingsPreviewCommandHandler,
} from "../../../settings/application/cqrs/commands/stage-settings-preview.command";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "../../../settings/application/cqrs/queries/get-member-settings.query";
import type { PreviewableSettingsOperation } from "../../../settings/application/services/member-settings.service";
import { chatInputSchema } from "./chat-input-schema";
import {
  ChatTool,
  type ChatToolProvider,
  type ChatToolScope,
} from "./chat-tool.decorator";

const SETTINGS_TOOL_DESCRIPTIONS: Record<SettingsOperation, string> = {
  getSettings: "Read my current reminder rules and preferences.",
  updatePreferences:
    "Preview changes to my display name, IANA time zone or 12h/24h clock. Omit unchanged fields.",
  updateReminders:
    "Preview toggles for my reminder rules. Omit unchanged rules. No push delivery.",
};

@ChatTool()
export class SettingsTool implements ChatToolProvider {
  constructor(
    @Inject(GetMemberSettingsQueryHandler)
    private readonly getMemberSettings: GetMemberSettingsQueryHandler,
    @Inject(StageSettingsPreviewCommandHandler)
    private readonly stageSettingsPreview: StageSettingsPreviewCommandHandler,
  ) {}

  buildToolSet(scope: ChatToolScope): ToolSet {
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
