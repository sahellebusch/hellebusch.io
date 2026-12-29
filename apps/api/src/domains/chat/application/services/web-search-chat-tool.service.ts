import { Inject, Injectable } from "@nestjs/common";
import { operations } from "@house/contract";
import { ChatModelPort } from "../../domain/ports/chat-model.port";

@Injectable()
export class WebSearchChatToolService {
  constructor(
    @Inject(ChatModelPort)
    private readonly modelPort: ChatModelPort,
  ) {}

  async search(query: string) {
    const result = await this.modelPort.search(query);
    return operations.web_search["~orpc"].outputSchema!.parse(result);
  }
}
