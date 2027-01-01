import { Inject, Injectable } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { choreCompletions, chores } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import type { ChoreEntity } from "../../domain/entities/chore.entity";
import type { ChoreCompletionEntity } from "../../domain/entities/chore-completion.entity";
import { StaleChoresRevisionError } from "../../domain/errors/chores.error";
import { ChoreUnitOfWorkPort } from "../../domain/ports/chore-unit-of-work.port";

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
      await tx.insert(choreCompletions).values(completion.snapshot());
      const snapshot = chore.snapshot();
      const updated = await tx
        .update(chores)
        .set({
          nextDueOn: snapshot.nextDueOn,
          revision: sql`${chores.revision} + 1`,
        })
        .where(
          and(eq(chores.id, chore.id), eq(chores.revision, expectedRevision)),
        )
        .returning({ revision: chores.revision });
      if (updated.length === 0) throw new StaleChoresRevisionError();
      return updated[0]!.revision;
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
      const snapshot = chore.snapshot();
      const updated = await tx
        .update(chores)
        .set({
          nextDueOn: snapshot.nextDueOn,
          revision: sql`${chores.revision} + 1`,
        })
        .where(
          and(eq(chores.id, chore.id), eq(chores.revision, expectedRevision)),
        )
        .returning({ revision: chores.revision });
      if (updated.length === 0) throw new StaleChoresRevisionError();
      return updated[0]!.revision;
    });
  }
}
