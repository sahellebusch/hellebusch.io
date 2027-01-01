import { Inject, Injectable } from "@nestjs/common";
import type { TodoList } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import type { Session } from "../../../../identity/domain/entities/session.entity";
import { ChoresService } from "../../services/chores.service";

export class ListTodosQuery extends Query<TodoList> {
  readonly session: Session;

  constructor(props: { session: Session }) {
    super();
    this.session = props.session;
  }
}

@Injectable()
export class ListTodosQueryHandler {
  constructor(
    @Inject(ChoresService)
    private readonly chores: ChoresService,
  ) {}

  execute(query: ListTodosQuery): Promise<TodoList> {
    return this.chores.listTodos(query.session);
  }
}
