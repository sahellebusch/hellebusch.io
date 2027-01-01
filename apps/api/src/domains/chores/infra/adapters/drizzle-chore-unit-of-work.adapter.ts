import { Inject, Injectable } from "@nestjs/common";
import { and, eq, sql, type InferSelectModel } from "drizzle-orm";
import { choreCompletions, chores } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { ChoreEntity } from "../../domain/entities/chore.entity";
import { ChoreCompletionEntity } from "../../domain/entities/chore-completion.entity";
import { StaleChoresRevisionError } from "../../domain/errors/chores.error";
import { ChoreUnitOfWorkPort } from "../../domain/ports/chore-unit-of-work.port";
import type { ChoreCompletionRecord } from "../../domain/types/chores.types";

type ChoreRow = InferSelectModel<typeof chores>;
type CompletionRow = InferSelectModel<typeof choreCompletions>;
type ChoreRecord = {
  id: string;
  name: string;
  notes: string;
  intervalCount: number;
  intervalUnit: ChoreRow["intervalUnit"];
  firstDueOn: string;
  nextDueOn: string;
  ownerSeat: ChoreRow["ownerSeat"];
  createdBySeat: ChoreRow["createdBySeat"];
  archivedAt: string | null;
};

@Injectable()
export class DrizzleChoreUnitOfWorkAdapter extends ChoreUnitOfWorkPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  complete(
    chore: ChoreEntity,
    completion: ChoreCompletionEntity,
    expectedRevision: number,
  ): Promise<number> {
    return this.database.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(choreCompletions)
        .values(this.toRecord(completion) as ChoreCompletionRecord)
        .returning();
      this.toDomain(inserted[0]!);
      const record = this.toRecord(chore) as ChoreRecord;
      const updated = await tx
        .update(chores)
        .set({
          nextDueOn: record.nextDueOn,
          revision: sql`${chores.revision} + 1`,
        })
        .where(
          and(eq(chores.id, chore.id), eq(chores.revision, expectedRevision)),
        )
        .returning();
      if (updated.length === 0) throw new StaleChoresRevisionError();
      return this.toDomain(updated[0]!).revision;
    });
  }

  undo(
    chore: ChoreEntity,
    completionId: string,
    expectedRevision: number,
  ): Promise<number> {
    return this.database.db.transaction(async (tx) => {
      await tx
        .delete(choreCompletions)
        .where(eq(choreCompletions.id, completionId));
      const record = this.toRecord(chore) as ChoreRecord;
      const updated = await tx
        .update(chores)
        .set({
          nextDueOn: record.nextDueOn,
          revision: sql`${chores.revision} + 1`,
        })
        .where(
          and(eq(chores.id, chore.id), eq(chores.revision, expectedRevision)),
        )
        .returning();
      if (updated.length === 0) throw new StaleChoresRevisionError();
      return this.toDomain(updated[0]!).revision;
    });
  }

  private toDomain(row: ChoreRow): ChoreEntity;
  private toDomain(row: CompletionRow): ChoreCompletionEntity;
  private toDomain(
    row: ChoreRow | CompletionRow,
  ): ChoreEntity | ChoreCompletionEntity {
    if ("choreId" in row) {
      return ChoreCompletionEntity.create({
        id: row.id,
        choreId: row.choreId,
        completedOn: row.completedOn,
        completedBySeat: row.completedBySeat === 2 ? 2 : 1,
        previousNextDueOn: row.previousNextDueOn,
        completedAt: row.completedAt,
      });
    }
    return ChoreEntity.create({
      revision: row.revision,
      chore: {
        id: row.id,
        name: row.name,
        notes: row.notes,
        interval: { count: row.intervalCount, unit: row.intervalUnit },
        firstDueOn: row.firstDueOn,
        nextDueOn: row.nextDueOn,
        ownerSeat:
          row.ownerSeat === 1 || row.ownerSeat === 2 ? row.ownerSeat : null,
        createdBySeat: row.createdBySeat === 2 ? 2 : 1,
        archivedAt: row.archivedAt,
      },
    });
  }

  private toRecord(
    entity: ChoreEntity | ChoreCompletionEntity,
  ): ChoreRecord | ChoreCompletionRecord {
    if (entity instanceof ChoreCompletionEntity) return entity.snapshot();
    const snapshot = entity.snapshot();
    return {
      id: snapshot.id,
      name: snapshot.name,
      notes: snapshot.notes,
      intervalCount: snapshot.interval.count,
      intervalUnit: snapshot.interval.unit,
      firstDueOn: snapshot.firstDueOn,
      nextDueOn: snapshot.nextDueOn,
      ownerSeat: snapshot.ownerSeat,
      createdBySeat: snapshot.createdBySeat,
      archivedAt: snapshot.archivedAt,
    };
  }
}
