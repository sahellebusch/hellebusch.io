import { Controller, Inject } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { ChoresService } from "../services/chores.service";

@Controller()
export class ChoresOrpcController {
  constructor(
    @Inject(ChoresService)
    private readonly chores: ChoresService,
  ) {}

  @Implement(contract.getChoreBoard)
  getChoreBoard(@MemberSession() session: Session) {
    return implement(contract.getChoreBoard).handler(() =>
      this.chores.getBoard(session),
    );
  }

  @Implement(contract.getChoresToday)
  getChoresToday(@MemberSession() session: Session) {
    return implement(contract.getChoresToday).handler(() =>
      this.chores.getToday(session),
    );
  }

  @Implement(contract.getChore)
  getChore(@MemberSession() session: Session) {
    return implement(contract.getChore).handler(({ input }) =>
      this.chores.getChore(session, input.id),
    );
  }

  @Implement(contract.listTodos)
  listTodos(@MemberSession() session: Session) {
    return implement(contract.listTodos).handler(() =>
      this.chores.listTodos(session),
    );
  }

  @Implement(contract.getTodo)
  getTodo(@MemberSession() session: Session) {
    return implement(contract.getTodo).handler(({ input }) =>
      this.chores.getTodo(session, input.id),
    );
  }

  @Implement(contract.saveChore)
  saveChore(@MemberSession() session: Session) {
    return implement(contract.saveChore).handler(({ input }) =>
      this.chores.saveChoreFromSession(session, input),
    );
  }

  @Implement(contract.archiveChore)
  archiveChore(@MemberSession() session: Session) {
    return implement(contract.archiveChore).handler(({ input }) =>
      this.chores.archiveChoreFromSession(session, input.id),
    );
  }

  @Implement(contract.saveTodo)
  saveTodo(@MemberSession() session: Session) {
    return implement(contract.saveTodo).handler(({ input }) =>
      this.chores.saveTodoFromSession(session, input),
    );
  }

  @Implement(contract.archiveTodo)
  archiveTodo(@MemberSession() session: Session) {
    return implement(contract.archiveTodo).handler(({ input }) =>
      this.chores.archiveTodoFromSession(session, input.id),
    );
  }

  @Implement(contract.completeChore)
  completeChore(@MemberSession() session: Session) {
    return implement(contract.completeChore).handler(({ input }) =>
      this.chores.completeChore(session, input.id),
    );
  }

  @Implement(contract.undoCompleteChore)
  undoCompleteChore(@MemberSession() session: Session) {
    return implement(contract.undoCompleteChore).handler(({ input }) =>
      this.chores.undoCompleteChore(session, input.id),
    );
  }

  @Implement(contract.assignChore)
  assignChore(@MemberSession() session: Session) {
    return implement(contract.assignChore).handler(({ input }) =>
      this.chores.assignChore(session, input.id, input.ownerSeat),
    );
  }

  @Implement(contract.completeTodo)
  completeTodo(@MemberSession() session: Session) {
    return implement(contract.completeTodo).handler(({ input }) =>
      this.chores.completeTodo(session, input.id),
    );
  }

  @Implement(contract.undoTodo)
  undoTodo(@MemberSession() session: Session) {
    return implement(contract.undoTodo).handler(({ input }) =>
      this.chores.undoTodo(session, input.id),
    );
  }

  @Implement(contract.assignTodo)
  assignTodo(@MemberSession() session: Session) {
    return implement(contract.assignTodo).handler(({ input }) =>
      this.chores.assignTodo(session, input.id, input.ownerSeat),
    );
  }
}
