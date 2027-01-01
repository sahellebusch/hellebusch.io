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
import { chores } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { ChoreEntity } from "../../domain/entities/chore.entity";
import { StaleChoresRevisionError } from "../../domain/errors/chores.error";
import {
  ChoreRepositoryPort,
  type FindManyChoreOptions,
  type FindOneChoreOptions,
} from "../../domain/ports/chore-repository.port";

type ChoreRow = InferSelectModel<typeof chores>;

@Injectable()
export class DrizzleChoreAdapter extends ChoreRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({ where }: FindOneChoreOptions): Promise<ChoreEntity | null> {
    const [row] = await this.database.db
      .select()
      .from(chores)
      .where(eq(chores.id, where.id))
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  async findMany({ where }: FindManyChoreOptions): Promise<ChoreEntity[]> {
    const archived = where?.archived;
    const rows = await this.database.db
      .select()
      .from(chores)
      .where(
        archived === true
          ? isNotNull(chores.archivedAt)
          : archived === false
            ? isNull(chores.archivedAt)
            : undefined,
      )
      .orderBy(asc(chores.nextDueOn), asc(chores.seq));
    return rows.map((row) => this.toDomain(row));
  }

  async save(entity: ChoreEntity, expectedRevision: number): Promise<number> {
    const record = this.toRecord(entity);
    if (expectedRevision === 0) {
      const inserted = await this.database.db
        .insert(chores)
        .values({ ...record, revision: 1 })
        .onConflictDoNothing()
        .returning({ revision: chores.revision });
      if (inserted.length === 0) throw new StaleChoresRevisionError();
      return 1;
    }
    const updated = await this.database.db
      .update(chores)
      .set({ ...record, revision: sql`${chores.revision} + 1` })
      .where(
        and(eq(chores.id, entity.id), eq(chores.revision, expectedRevision)),
      )
      .returning({ revision: chores.revision });
    if (updated.length === 0) throw new StaleChoresRevisionError();
    return updated[0]!.revision;
  }

  private toDomain(row: ChoreRow): ChoreEntity {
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

  private toRecord(entity: ChoreEntity) {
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
