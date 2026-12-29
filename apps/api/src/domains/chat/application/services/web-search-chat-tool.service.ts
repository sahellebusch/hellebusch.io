import { Inject, Injectable } from "@nestjs/common";
import { operations } from "@house/contract";
import { ChatModelPort } from "../../domain/ports/chat-model.port";

@Injectable()
export class WebSearchChatToolService {
  constructor(
    @Inject(ChatModelPort)
    private readonly modelPort: ChatModelPort,
  ) {}

  providerTools(): unknown {
    return this.modelPort.searchTools();
  }

  search() {
    return operations.web_search["~orpc"].outputSchema!.parse({ results: [] });
  }
}
