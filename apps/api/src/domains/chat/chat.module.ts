import { Module, type DynamicModule } from "@nestjs/common";
import { DiscoveryModule } from "@nestjs/core";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { HealthModule } from "../health/health.module";
import { PreviewsModule } from "../previews/previews.module";
import { SettingsModule } from "../settings/settings.module";
import { ChatOrpcController } from "./application/controllers/chat.orpc.controller";
import { ChatToolRegistryService } from "./application/services/chat-tool-registry.service";
import { HealthChatToolService } from "./application/services/health-chat-tool.service";
import { HouseholdChatService } from "./application/services/household-chat.service";
import { PreviewDecisionService } from "./application/services/preview-decision.service";
import { WebSearchChatToolService } from "./application/services/web-search-chat-tool.service";
import { HealthTool } from "./application/tools/health.tool";
import { RegimenTool } from "./application/tools/regimen.tool";
import { SettingsTool } from "./application/tools/settings.tool";
import { WebSearchTool } from "./application/tools/web-search.tool";
import { ChatModelPort } from "./domain/ports/chat-model.port";
import { ChatCycleIntentDomainService } from "./domain/services/chat-cycle-intent.service";
import { ChatGuardrailsDomainService } from "./domain/services/chat-guardrails.service";
import { XaiChatModelAdapter } from "./infra/adapters/xai-chat-model.adapter";

@Module({})
export class ChatModule {}

export function registerChatModule(model?: LanguageModelV4): DynamicModule {
  return {
    module: ChatModule,
    imports: [DiscoveryModule, PreviewsModule, SettingsModule, HealthModule],
    controllers: [ChatOrpcController],
    providers: [
      ChatGuardrailsDomainService,
      ChatCycleIntentDomainService,
      {
        provide: ChatModelPort,
        useFactory: () => new XaiChatModelAdapter(model),
      },
      HealthChatToolService,
      WebSearchChatToolService,
      SettingsTool,
      HealthTool,
      RegimenTool,
      WebSearchTool,
      ChatToolRegistryService,
      PreviewDecisionService,
      HouseholdChatService,
    ],
  };
}
