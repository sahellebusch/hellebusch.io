import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { DiscoveryService } from "@nestjs/core";
import type { ToolSet } from "ai";
import type { ChatConversationTurn } from "../../domain/services/chat-cycle-intent.service";
import {
  ChatToolMarker,
  type ChatToolProvider,
  type ChatToolScope,
} from "../../../../shared/chat-tool.decorator";

function isChatToolProvider(instance: unknown): instance is ChatToolProvider {
  return (
    typeof instance === "object" &&
    instance !== null &&
    "buildToolSet" in instance &&
    typeof instance.buildToolSet === "function"
  );
}

@Injectable()
export class ChatToolRegistryService implements OnModuleInit {
  private providers: ChatToolProvider[] = [];

  constructor(
    @Inject(DiscoveryService)
    private readonly discovery: DiscoveryService,
  ) {}

  onModuleInit(): void {
    this.providers = this.discovery
      .getProviders({ metadataKey: ChatToolMarker.KEY })
      .map((wrapper) => wrapper.instance)
      .filter(isChatToolProvider);
  }

  buildToolSet(
    scope: ChatToolScope,
    message: string,
    history?: readonly ChatConversationTurn[],
  ): ToolSet {
    const tools: ToolSet = Object.create(null);
    for (const provider of this.providers) {
      Object.assign(tools, provider.buildToolSet(scope, message, history));
    }
    return tools;
  }
}
