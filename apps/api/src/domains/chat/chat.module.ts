import { Module, type DynamicModule } from "@nestjs/common";
import { DiscoveryModule } from "@nestjs/core";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { HealthModule } from "../health/health.module";
import {
  registerKitchenModule,
  type KitchenRuntimePorts,
} from "../kitchen/kitchen.module";
import { PreviewsModule } from "../previews/previews.module";
import { SettingsModule } from "../settings/settings.module";
import { registerWorkoutModule } from "../workout/workout.module";
import type { WorkoutSuggestionPort } from "../workout/domain/ports/workout-suggestion.port";
import { ChatOrpcController } from "./application/controllers/chat.orpc.controller";
import { ChatConversationService } from "./application/services/chat-conversation.service";
import { ChatToolRegistryService } from "./application/services/chat-tool-registry.service";
import { HealthChatToolService } from "./application/services/health-chat-tool.service";
import { HouseholdChatService } from "./application/services/household-chat.service";
import { PreviewDecisionService } from "./application/services/preview-decision.service";
import { HealthTool } from "./application/tools/health.tool";
import { RegimenTool } from "./application/tools/regimen.tool";
import { SettingsTool } from "./application/tools/settings.tool";
import { KitchenTool } from "./application/tools/kitchen.tool";
import { WorkoutTool } from "./application/tools/workout.tool";
import { ChatModelPort } from "./domain/ports/chat-model.port";
import { ChatTranscriptRepositoryPort } from "./domain/ports/chat-transcript-repository.port";
import { ChatCycleIntentDomainService } from "./domain/services/chat-cycle-intent.service";
import { ChatGuardrailsDomainService } from "./domain/services/chat-guardrails.service";
import { DrizzleChatTranscriptAdapter } from "./infra/adapters/drizzle-chat-transcript.adapter";
import { XaiChatModelAdapter } from "./infra/adapters/xai-chat-model.adapter";

@Module({})
export class ChatModule {}

export function registerChatModule(
  model?: LanguageModelV4,
  suggestions?: WorkoutSuggestionPort,
  kitchen?: KitchenRuntimePorts,
): DynamicModule {
  return {
    module: ChatModule,
    imports: [
      DiscoveryModule,
      PreviewsModule,
      SettingsModule,
      HealthModule,
      registerWorkoutModule(suggestions),
      registerKitchenModule(kitchen),
    ],
    controllers: [ChatOrpcController],
    providers: [
      ChatGuardrailsDomainService,
      ChatCycleIntentDomainService,
      {
        provide: ChatModelPort,
        useFactory: () => new XaiChatModelAdapter(model),
      },
      HealthChatToolService,
      SettingsTool,
      HealthTool,
      RegimenTool,
      WorkoutTool,
      KitchenTool,
      ChatToolRegistryService,
      PreviewDecisionService,
      {
        provide: ChatTranscriptRepositoryPort,
        useClass: DrizzleChatTranscriptAdapter,
      },
      ChatConversationService,
      HouseholdChatService,
    ],
  };
}
