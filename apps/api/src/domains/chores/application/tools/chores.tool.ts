import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import { z } from "zod";
import {
  choresOperations,
  saveChoreInput,
  saveTodoInput,
  type ChoresOperation,
  type Input,
} from "@house/contract";
import { chatInputSchema } from "../../../../shared/chat-input-schema";
import {
  ChatTool,
  type ChatToolProvider,
  type ChatToolScope,
} from "../../../../shared/chat-tool.decorator";
import { ChoresService } from "../services/chores.service";

const ownerSeat = z.union([z.literal(1), z.literal(2)]).nullable();
const entityId = z.strictObject({ id: z.string() });

const CHORES_TOOL_DESCRIPTIONS: Record<ChoresOperation, string> = {
  getChoreBoard:
    "List household chores and open to-dos, including overdue and due-today chores. This never writes.",
  getChoresToday:
    "List the household chores that are overdue or due today. This never writes.",
  getChore: "Open one household chore by id. This never writes.",
  listTodos:
    "List open household to-dos and to-dos completed today. This never writes.",
  getTodo: "Open one household to-do by id. This never writes.",
};

@ChatTool()
export class ChoresTool implements ChatToolProvider {
  constructor(
    @Inject(ChoresService)
    private readonly chores: ChoresService,
  ) {}

  buildToolSet(scope: ChatToolScope): ToolSet {
    const tools: ToolSet = Object.create(null);
    const session = {
      seat: scope.seat,
      key: scope.key,
      expires: 0,
    };
    for (const operation of Object.keys(
      choresOperations,
    ) as ChoresOperation[]) {
      const schema = choresOperations[operation]["~orpc"];
      tools[operation] = dynamicTool({
        description: CHORES_TOOL_DESCRIPTIONS[operation],
        inputSchema: chatInputSchema(schema.inputSchema!),
        execute: async (input) => {
          const parsed = schema.inputSchema!.parse(input);
          if (operation === "getChoreBoard") {
            return schema.outputSchema!.parse(
              await this.chores.getBoard(session),
            );
          }
          if (operation === "getChoresToday") {
            return schema.outputSchema!.parse(
              await this.chores.getToday(session),
            );
          }
          if (operation === "getChore") {
            return schema.outputSchema!.parse(
              await this.chores.getChore(
                session,
                (parsed as Input<"getChore">).id,
              ),
            );
          }
          if (operation === "listTodos") {
            return schema.outputSchema!.parse(
              await this.chores.listTodos(session),
            );
          }
          return schema.outputSchema!.parse(
            await this.chores.getTodo(session, (parsed as Input<"getTodo">).id),
          );
        },
      });
    }

    tools.saveChore = dynamicTool({
      description:
        "Save a new recurring household chore or update one now. Need a name, interval, and first due date. Never invent a schedule. This writes immediately.",
      inputSchema: chatInputSchema(saveChoreInput),
      execute: async (input) => {
        return this.chores.saveChore(session, saveChoreInput.parse(input));
      },
    });
    tools.archiveChore = dynamicTool({
      description:
        "Archive a household chore so it leaves the board. This writes immediately.",
      inputSchema: chatInputSchema(entityId),
      execute: async (input) => {
        const parsed = entityId.parse(input);
        return this.chores.archiveChore(session, parsed.id);
      },
    });
    tools.saveTodo = dynamicTool({
      description:
        "Save a new household to-do or update one now. Need a title. Optional due date, notes, owner, and category (errand, home, kitchen, household). This writes immediately.",
      inputSchema: chatInputSchema(saveTodoInput),
      execute: async (input) => {
        return this.chores.saveTodo(session, saveTodoInput.parse(input));
      },
    });
    tools.archiveTodo = dynamicTool({
      description:
        "Archive a household to-do so it leaves the list. This writes immediately.",
      inputSchema: chatInputSchema(entityId),
      execute: async (input) => {
        const parsed = entityId.parse(input);
        return this.chores.archiveTodo(session, parsed.id);
      },
    });
    tools.completeChore = dynamicTool({
      description:
        "Mark a household chore done now. This writes immediately. Use getChoreBoard first if you need the id.",
      inputSchema: chatInputSchema(entityId),
      execute: async (input) => {
        const parsed = entityId.parse(input);
        return this.chores.completeChore(session, parsed.id);
      },
    });
    tools.undoCompleteChore = dynamicTool({
      description:
        "Undo the latest completion of a household chore and restore its previous due date. This writes immediately.",
      inputSchema: chatInputSchema(entityId),
      execute: async (input) => {
        const parsed = entityId.parse(input);
        return this.chores.undoCompleteChore(session, parsed.id);
      },
    });
    tools.assignChore = dynamicTool({
      description:
        "Assign a household chore to seat 1, seat 2, or null to leave it unassigned. This writes immediately.",
      inputSchema: chatInputSchema(
        z.strictObject({ id: z.string(), ownerSeat }),
      ),
      execute: async (input) => {
        const parsed = z
          .strictObject({ id: z.string(), ownerSeat })
          .parse(input);
        return this.chores.assignChore(session, parsed.id, parsed.ownerSeat);
      },
    });
    tools.completeTodo = dynamicTool({
      description:
        "Mark a household to-do done now. This writes immediately. Use listTodos first if you need the id.",
      inputSchema: chatInputSchema(entityId),
      execute: async (input) => {
        const parsed = entityId.parse(input);
        return this.chores.completeTodo(session, parsed.id);
      },
    });
    tools.undoTodo = dynamicTool({
      description:
        "Reopen a household to-do that was completed today. This writes immediately.",
      inputSchema: chatInputSchema(entityId),
      execute: async (input) => {
        const parsed = entityId.parse(input);
        return this.chores.undoTodo(session, parsed.id);
      },
    });
    tools.assignTodo = dynamicTool({
      description:
        "Assign a household to-do to seat 1, seat 2, or null to leave it unassigned. This writes immediately.",
      inputSchema: chatInputSchema(
        z.strictObject({ id: z.string(), ownerSeat }),
      ),
      execute: async (input) => {
        const parsed = z
          .strictObject({ id: z.string(), ownerSeat })
          .parse(input);
        return this.chores.assignTodo(session, parsed.id, parsed.ownerSeat);
      },
    });
    return tools;
  }
}
