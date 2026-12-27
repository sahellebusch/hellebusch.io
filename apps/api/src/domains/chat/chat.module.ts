import { Module, type DynamicModule } from "@nestjs/common";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { MemberStateModule } from "../member-state/member-state.module";
import { ChatOrpcController } from "./application/controllers/chat.orpc.controller";
import { HouseholdChatService } from "./application/services/household-chat.service";
import { MemberSettingsTool } from "./application/tools/member-settings.tool";
import { ChatModelPort } from "./domain/ports/chat-model.port";
import { ChatGuardrailsDomainService } from "./domain/services/chat-guardrails.service";
import { XaiChatModelAdapter } from "./infra/adapters/xai-chat-model.adapter";

@Module({})
export class ChatModule {}

export function registerChatModule(model?: LanguageModelV4): DynamicModule {
  return {
    module: ChatModule,
    imports: [MemberStateModule],
    controllers: [ChatOrpcController],
    providers: [
      ChatGuardrailsDomainService,
      {
        provide: ChatModelPort,
        useFactory: () => new XaiChatModelAdapter(model),
      },
      MemberSettingsTool,
      HouseholdChatService,
    ],
  };
}
