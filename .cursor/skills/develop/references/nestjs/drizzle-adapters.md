# Develop#DrizzleAdapters

How to build and test Drizzle repository adapters in `apps/api`.
The rules live in [`infrastructure-layer.mdc`](../../../../rules/ddd/infrastructure-layer.mdc). The design is in [guide § Infrastructure layer](../../../../../documentation/Architecture/Domain%20Driven%20Architecture.md#infrastructure-layer).

## Checklist

- [ ] Abstract port class in `domain/ports/<name>.port.ts` using `Where` / `WhereUnique` from `src/shared/ddd/repository-query.types.ts`
- [ ] Concrete adapter in `infra/adapters/drizzle-<name>.adapter.ts` implementing the port
- [ ] Inject `DrizzleDatabase` from `src/modules/database/`
- [ ] Map database rows exclusively via `private toDomain(record)` and `private toRecord(aggregate)`
- [ ] Bind `{ provide: SomeRepositoryPort, useClass: DrizzleSomeAdapter }` in the owning Domain module
- [ ] Cover round-trip persistence, not-found behavior, and concurrency invariants against a disposable PostgreSQL database in `apps/api/test/`

## Adapter pattern with optimistic concurrency

```typescript
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, sql, type InferSelectModel } from "drizzle-orm";
import { members } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { MemberStateAggregate } from "../../domain/aggregates/member-state.aggregate";
import { StaleMemberRevisionError } from "../../domain/errors/member-state.error";
import {
  type FindOneMemberStateOptions,
  MemberStateRepositoryPort,
} from "../../domain/ports/member-state-repository.port";

type MemberRow = Pick<
  InferSelectModel<typeof members>,
  "seat" | "data" | "revision"
>;

@Injectable()
export class DrizzleMemberStateAdapter implements MemberStateRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {}

  async findOne({
    where,
  }: FindOneMemberStateOptions): Promise<MemberStateAggregate | null> {
    const [record] = await this.database.db
      .select({
        seat: members.seat,
        data: members.data,
        revision: members.revision,
      })
      .from(members)
      .where(eq(members.seat, where.seat))
      .limit(1);
    return record ? this.toDomain(record) : null;
  }

  async save(
    aggregate: MemberStateAggregate,
    expectedRevision: number,
  ): Promise<number> {
    const record = this.toRecord(aggregate);
    const updated = await this.database.db
      .update(members)
      .set({
        data: record.data,
        revision: sql`${members.revision} + 1`,
      })
      .where(
        and(
          eq(members.seat, record.seat),
          eq(members.revision, expectedRevision),
        ),
      )
      .returning({ revision: members.revision });

    if (updated.length !== 1) {
      throw new StaleMemberRevisionError();
    }
    return updated[0].revision;
  }

  private toDomain(record: MemberRow): MemberStateAggregate {
    return MemberStateAggregate.create({
      seat: record.seat,
      revision: record.revision,
      data: record.data,
    });
  }

  private toRecord(aggregate: MemberStateAggregate) {
    return {
      seat: aggregate.seat,
      data: aggregate.data,
    };
  }
}
```

## Anti-patterns

- Importing `DrizzleMemberStateAdapter` directly in application services or controllers (always inject `MemberStateRepositoryPort`).
- Returning raw `InferSelectModel<typeof members>` rows outside the adapter.
- Updating `members.data` without checking `members.revision` on the `WHERE` clause.
- Editing SQL files under `apps/api/drizzle/` by hand instead of updating `apps/api/src/db/schema.ts` and running `pnpm run db:generate`.
