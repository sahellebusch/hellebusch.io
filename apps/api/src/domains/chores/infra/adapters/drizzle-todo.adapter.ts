import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  eq,
  isNotNull,
  isNull,
  sql,
  type InferSelectModel,
} from "drizzle-orm";
import { todos } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { TodoEntity } from "../../domain/entities/todo.entity";
import { StaleChoresRevisionError } from "../../domain/errors/chores.error";
import {
  TodoRepositoryPort,
  type FindManyTodoOptions,
  type FindOneTodoOptions,
} from "../../domain/ports/todo-repository.port";

type TodoRow = InferSelectModel<typeof todos>;

@Injectable()
export class DrizzleTodoAdapter extends TodoRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({ where }: FindOneTodoOptions): Promise<TodoEntity | null> {
    const [row] = await this.database.db
      .select()
      .from(todos)
      .where(eq(todos.id, where.id))
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  async findMany({ where }: FindManyTodoOptions): Promise<TodoEntity[]> {
    const archived = where?.archived;
    const rows = await this.database.db
      .select()
      .from(todos)
      .where(
        archived === true
          ? isNotNull(todos.archivedAt)
          : archived === false
            ? isNull(todos.archivedAt)
            : undefined,
      )
      .orderBy(asc(todos.seq));
    return rows.map((row) => this.toDomain(row));
  }

  async save(entity: TodoEntity, expectedRevision: number): Promise<number> {
    const record = this.toRecord(entity);
    if (expectedRevision === 0) {
      const inserted = await this.database.db
        .insert(todos)
        .values({ ...record, revision: 1 })
        .onConflictDoNothing()
        .returning({ revision: todos.revision });
      if (inserted.length === 0) throw new StaleChoresRevisionError();
      return 1;
    }
    const updated = await this.database.db
      .update(todos)
      .set({ ...record, revision: sql`${todos.revision} + 1` })
      .where(and(eq(todos.id, entity.id), eq(todos.revision, expectedRevision)))
      .returning({ revision: todos.revision });
    if (updated.length === 0) throw new StaleChoresRevisionError();
    return updated[0]!.revision;
  }

  private toDomain(row: TodoRow): TodoEntity {
    return TodoEntity.create({
      revision: row.revision,
      todo: {
        id: row.id,
        title: row.title,
        notes: row.notes,
        dueOn: row.dueOn,
        category:
          row.category === "errand" ||
          row.category === "home" ||
          row.category === "kitchen" ||
          row.category === "household"
            ? row.category
            : null,
        ownerSeat:
          row.ownerSeat === 1 || row.ownerSeat === 2 ? row.ownerSeat : null,
        createdBySeat: row.createdBySeat === 2 ? 2 : 1,
        completedAt: row.completedAt,
        completedBySeat:
          row.completedBySeat === 1 || row.completedBySeat === 2
            ? row.completedBySeat
            : null,
        archivedAt: row.archivedAt,
      },
    });
  }

  private toRecord(entity: TodoEntity) {
    const snapshot = entity.snapshot();
    return {
      id: snapshot.id,
      title: snapshot.title,
      notes: snapshot.notes,
      dueOn: snapshot.dueOn,
      category: snapshot.category,
      ownerSeat: snapshot.ownerSeat,
      createdBySeat: snapshot.createdBySeat,
      completedAt: snapshot.completedAt,
      completedBySeat: snapshot.completedBySeat,
      archivedAt: snapshot.archivedAt,
    };
  }
}
