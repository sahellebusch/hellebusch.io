import { Inject, Injectable } from "@nestjs/common";
import { asc, eq, type InferSelectModel } from "drizzle-orm";
import { choreCompletions } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { ChoreCompletionEntity } from "../../domain/entities/chore-completion.entity";
import {
  ChoreCompletionRepositoryPort,
  type DeleteChoreCompletionOptions,
  type FindManyChoreCompletionOptions,
  type FindOneChoreCompletionOptions,
} from "../../domain/ports/chore-completion-repository.port";

type CompletionRow = InferSelectModel<typeof choreCompletions>;

@Injectable()
export class DrizzleChoreCompletionAdapter extends ChoreCompletionRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOneChoreCompletionOptions): Promise<ChoreCompletionEntity | null> {
    const [row] = await this.database.db
      .select()
      .from(choreCompletions)
      .where(eq(choreCompletions.id, where.id))
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  async findMany({
    where,
  }: FindManyChoreCompletionOptions): Promise<ChoreCompletionEntity[]> {
    const rows = await this.database.db
      .select()
      .from(choreCompletions)
      .where(
        where?.choreId
          ? eq(choreCompletions.choreId, where.choreId)
          : undefined,
      )
      .orderBy(asc(choreCompletions.seq));
    return rows.map((row) => this.toDomain(row));
  }

  async save(entity: ChoreCompletionEntity): Promise<void> {
    await this.database.db
      .insert(choreCompletions)
      .values(this.toRecord(entity));
  }

  async delete({ where }: DeleteChoreCompletionOptions): Promise<void> {
    await this.database.db
      .delete(choreCompletions)
      .where(eq(choreCompletions.id, where.id));
  }

  private toDomain(row: CompletionRow): ChoreCompletionEntity {
    return ChoreCompletionEntity.create({
      id: row.id,
      choreId: row.choreId,
      completedOn: row.completedOn,
      completedBySeat: row.completedBySeat === 2 ? 2 : 1,
      previousNextDueOn: row.previousNextDueOn,
      completedAt: row.completedAt,
    });
  }

  private toRecord(entity: ChoreCompletionEntity) {
    return entity.snapshot();
  }
}
