import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import { operations } from "@house/contract";
import {
  GetRegimenFactsQuery,
  GetRegimenFactsQueryHandler,
} from "../../../health/application/cqrs/queries/get-regimen-facts.query";
import { chatInputSchema } from "../../../../shared/chat-input-schema";
import {
  ChatTool,
  type ChatToolProvider,
  type ChatToolScope,
} from "../../../../shared/chat-tool.decorator";

@ChatTool()
export class RegimenTool implements ChatToolProvider {
  constructor(
    @Inject(GetRegimenFactsQueryHandler)
    private readonly getRegimenFacts: GetRegimenFactsQueryHandler,
  ) {}

  buildToolSet(scope: ChatToolScope): ToolSet {
    const schema = operations.getRegimen["~orpc"];
    return {
      getRegimen: dynamicTool({
        description:
          "Read one relevant part of my saved regimen: peptide or supplement items, mixes, schedules, or today's doses. Read only what you need before answering or proposing a change. This never writes.",
        inputSchema: chatInputSchema(schema.inputSchema!),
        execute: async (input) => {
          const args = schema.inputSchema!.parse(input);
          const facts = await this.getRegimenFacts.execute(
            new GetRegimenFactsQuery({
              seat: scope.seat,
              kind: args.kind,
              section: args.section,
            }),
          );
          return schema.outputSchema!.parse(facts);
        },
      }),
    };
  }
}
