import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import { operations } from "@house/contract";
import { WebSearchChatToolService } from "../services/web-search-chat-tool.service";
import { chatInputSchema } from "./chat-input-schema";
import { ChatTool, type ChatToolProvider } from "./chat-tool.decorator";

@ChatTool()
export class WebSearchTool implements ChatToolProvider {
  constructor(
    @Inject(WebSearchChatToolService)
    private readonly webSearch: WebSearchChatToolService,
  ) {}

  buildToolSet(): ToolSet {
    const providerTools = this.webSearch.providerTools() as ToolSet;
    if (providerTools.web_search) {
      return { web_search: providerTools.web_search };
    }
    const schema = operations.web_search["~orpc"];
    return {
      web_search: dynamicTool({
        description:
          "Search the web for current public facts such as weather, places, products, or news. Do not use this for saved household settings or regimen.",
        inputSchema: chatInputSchema(schema.inputSchema!),
        execute: async (input) => {
          schema.inputSchema!.parse(input);
          return this.webSearch.search();
        },
      }),
    };
  }
}
