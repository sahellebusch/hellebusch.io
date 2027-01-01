import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import {
  choresOperations,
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

const CHORES_TOOL_DESCRIPTIONS: Record<ChoresOperation, string> = {
  getChoreBoard:
    "List household chores and open to-dos, including overdue and due-today chores. This never writes.",
  getChoresToday:
    "List the household chores that are overdue or due today. This never writes.",
  getChore: "Open one household chore by id. This never writes.",
  listTodos:
    "List open household to-dos and to-dos completed today. This never writes.",
  getTodo: "Open one household to-do by id. This never writes.",
  saveChore:
    "Save a new recurring household chore or update one now. Need a name, interval, and first due date. Never invent a schedule. This writes immediately.",
  archiveChore:
    "Archive a household chore so it leaves the board. This writes immediately.",
  saveTodo:
    "Save a new household to-do or update one now. Need a title. Optional due date, notes, owner, and category (errand, home, kitchen, household). This writes immediately.",
  archiveTodo:
    "Archive a household to-do so it leaves the list. This writes immediately.",
  completeChore:
    "Mark a household chore done now. This writes immediately. Use getChoreBoard first if you need the id.",
  undoCompleteChore:
    "Undo the latest completion of a household chore and restore its previous due date. This writes immediately.",
  assignChore:
    "Assign a household chore to seat 1, seat 2, or null to leave it unassigned. This writes immediately.",
  completeTodo:
    "Mark a household to-do done now. This writes immediately. Use listTodos first if you need the id.",
  undoTodo:
    "Reopen a household to-do that was completed today. This writes immediately.",
  assignTodo:
    "Assign a household to-do to seat 1, seat 2, or null to leave it unassigned. This writes immediately.",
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
          if (operation === "getTodo") {
            return schema.outputSchema!.parse(
              await this.chores.getTodo(
                session,
                (parsed as Input<"getTodo">).id,
              ),
            );
          }
          if (operation === "saveChore") {
            return schema.outputSchema!.parse(
              await this.chores.saveChore(
                session,
                parsed as Input<"saveChore">,
              ),
            );
          }
          if (operation === "archiveChore") {
            return schema.outputSchema!.parse(
              await this.chores.archiveChore(
                session,
                (parsed as Input<"archiveChore">).id,
              ),
            );
          }
          if (operation === "saveTodo") {
            return schema.outputSchema!.parse(
              await this.chores.saveTodo(session, parsed as Input<"saveTodo">),
            );
          }
          if (operation === "archiveTodo") {
            return schema.outputSchema!.parse(
              await this.chores.archiveTodo(
                session,
                (parsed as Input<"archiveTodo">).id,
              ),
            );
          }
          if (operation === "completeChore") {
            return schema.outputSchema!.parse(
              await this.chores.completeChore(
                session,
                (parsed as Input<"completeChore">).id,
              ),
            );
          }
          if (operation === "undoCompleteChore") {
            return schema.outputSchema!.parse(
              await this.chores.undoCompleteChore(
                session,
                (parsed as Input<"undoCompleteChore">).id,
              ),
            );
          }
          if (operation === "assignChore") {
            const assign = parsed as Input<"assignChore">;
            return schema.outputSchema!.parse(
              await this.chores.assignChore(
                session,
                assign.id,
                assign.ownerSeat,
              ),
            );
          }
          if (operation === "completeTodo") {
            return schema.outputSchema!.parse(
              await this.chores.completeTodo(
                session,
                (parsed as Input<"completeTodo">).id,
              ),
            );
          }
          if (operation === "undoTodo") {
            return schema.outputSchema!.parse(
              await this.chores.undoTodo(
                session,
                (parsed as Input<"undoTodo">).id,
              ),
            );
          }
          const assign = parsed as Input<"assignTodo">;
          return schema.outputSchema!.parse(
            await this.chores.assignTodo(session, assign.id, assign.ownerSeat),
          );
        },
      });
    }
    return tools;
  }
}
