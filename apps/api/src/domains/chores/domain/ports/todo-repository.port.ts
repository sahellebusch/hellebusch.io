import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { TodoEntity } from "../entities/todo.entity";

export type TodoWhereUnique = WhereUnique<{ id: string }>;
export type TodoWhere = Where<{ archived: boolean }>;

export type FindOneTodoOptions = { where: TodoWhereUnique };
export type FindManyTodoOptions = { where?: TodoWhere };

export abstract class TodoRepositoryPort {
  abstract findOne(options: FindOneTodoOptions): Promise<TodoEntity | null>;
  abstract findMany(options: FindManyTodoOptions): Promise<TodoEntity[]>;
  abstract save(entity: TodoEntity, expectedRevision: number): Promise<number>;
}
