# Develop#DrizzleAdapters

How to build and test Drizzle repository adapters in `apps/api`.
The rules live in [`infrastructure-layer.mdc`](../../../../rules/ddd/infrastructure-layer.mdc). The design is in [guide § Infrastructure layer](../../../../../documentation/Architecture/Domain%20Driven%20Architecture.md#infrastructure-layer).

## Checklist

- [ ] Abstract port class in `domain/ports/<name>.port.ts` using `Where` / `WhereUnique` / `NonEmptyWhere` from `src/shared/ddd/repository-query.types.ts`, with `delete({ where })` for deletes
- [ ] Concrete adapter in `infra/adapters/drizzle-<name>.adapter.ts` implementing the port
- [ ] Inject `DrizzleDatabase` from `src/modules/database/`
- [ ] Map database rows exclusively via `private toDomain(record)` and `private toRecord(aggregate)`
- [ ] Bind `{ provide: SomeRepositoryPort, useClass: DrizzleSomeAdapter }` in the owning Domain module
- [ ] Cover round-trip persistence, not-found behavior, and concurrency invariants against a disposable PostgreSQL database in `apps/api/test/`

## Adapter pattern with optimistic concurrency

```typescript
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, sql, type InferSelectModel } from "drizzle-orm";
import { memberSettings } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { MemberSettingsAggregate } from "../../domain/aggregates/member-settings.aggregate";
import { StaleSettingsRevisionError } from "../../domain/errors/settings.error";
import {
  type FindOneMemberSettingsOptions,
  MemberSettingsRepositoryPort,
} from "../../domain/ports/member-settings-repository.port";

type MemberSettingsRow = InferSelectModel<typeof memberSettings>;

@Injectable()
export class DrizzleMemberSettingsAdapter implements MemberSettingsRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {}

  async findOne({
    where,
  }: FindOneMemberSettingsOptions): Promise<MemberSettingsAggregate | null> {
    const [record] = await this.database.db
      .select()
      .from(memberSettings)
      .where(eq(memberSettings.seat, where.seat))
      .limit(1);
    return record ? this.toDomain(record) : null;
  }

  async save(
    aggregate: MemberSettingsAggregate,
    expectedRevision: number,
  ): Promise<number> {
    const record = this.toRecord(aggregate);
    const updated = await this.database.db
      .update(memberSettings)
      .set({
        preferences: record.preferences,
        reminders: record.reminders,
        revision: sql`${memberSettings.revision} + 1`,
      })
      .where(
        and(
          eq(memberSettings.seat, record.seat),
          eq(memberSettings.revision, expectedRevision),
        ),
      )
      .returning({ revision: memberSettings.revision });

    if (updated.length !== 1) {
      throw new StaleSettingsRevisionError();
    }
    return updated[0].revision;
  }

  private toDomain(record: MemberSettingsRow): MemberSettingsAggregate {
    return MemberSettingsAggregate.create({
      seat: record.seat,
      revision: record.revision,
      data: { preferences: record.preferences, reminders: record.reminders },
    });
  }

  private toRecord(aggregate: MemberSettingsAggregate) {
    const data = aggregate.data;
    return {
      seat: aggregate.seat,
      preferences: data.preferences,
      reminders: data.reminders,
    };
  }
}
```

## Anti-patterns

- Importing `DrizzleMemberSettingsAdapter` directly in application services or controllers (always inject `MemberSettingsRepositoryPort`).
- Returning raw `InferSelectModel<typeof memberSettings>` rows outside the adapter.
- Updating versioned tables without checking `revision` on the `WHERE` clause.
- Editing SQL files under `apps/api/drizzle/` by hand instead of updating `apps/api/src/db/schema.ts` and running `pnpm run db:generate -- --name <snake_case_name>`.
- Generating a migration without `--name`, or accepting a Drizzle default `adjective_hero` filename.
