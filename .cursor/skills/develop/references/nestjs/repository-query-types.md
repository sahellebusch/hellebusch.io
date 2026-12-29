# Develop#RepositoryQueryTypes

How repository ports (`apps/api/src/domains/**/domain/ports/*.port.ts`) type their read, lookup, and delete options.
The shared types live in `apps/api/src/shared/ddd/repository-query.types.ts`. The rule is in [`services-and-ports.mdc`](../../../../rules/ddd/services-and-ports.mdc).

## Available types

| Type                | Purpose                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `Where<TFields>`    | Multi-field filter object where every filter property is optional       |
| `WhereUnique<TMap>` | Single-record lookup requiring **exactly one** unique key from `TMap`   |
| `OneOf<T>`          | Discriminated union enforcing that exactly one key from `T` is supplied |
| `Comparison<T>`     | Optional `eq` / `lte` / `lt` / `gte` / `gt` operators for a field       |
| `NonEmptyWhere<T>`  | `Where` that requires at least one field, used by `delete({ where })`   |
| `DeleteOptions<T>`  | `{ where: T }` wrapper for repository deletes                           |

## `OneOf` and `WhereUnique`

`OneOf<T>` enforces at compile time that callers provide one—and only one—unique selector key:

```typescript
import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";

export type CredentialWhereUnique = WhereUnique<{
  seat: number;
}>;

export type FindOneCredentialOptions = {
  where: CredentialWhereUnique;
};
```

## Port convention

Wrap selectors in named `FindOne*Options` and `FindMany*Options` types:

```typescript
import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { MemberSettingsAggregate } from "../aggregates/member-settings.aggregate";

export type MemberSettingsWhereUnique = WhereUnique<{ seat: number }>;
export type MemberSettingsWhere = Where<{ seats: readonly number[] }>;

export type FindOneMemberSettingsOptions = { where: MemberSettingsWhereUnique };
export type FindManyMemberSettingsOptions = { where?: MemberSettingsWhere };

export abstract class MemberSettingsRepositoryPort {
  abstract findOne(
    options: FindOneMemberSettingsOptions,
  ): Promise<MemberSettingsAggregate | null>;
  abstract save(
    aggregate: MemberSettingsAggregate,
    expectedRevision: number,
  ): Promise<number>;
}
```

## Key rules

1. `where` is **required** on single-row lookups (`findOne`) and **optional** on list queries (`findMany`) when unbounded reads are valid.
2. Only include genuinely unique keys in `WhereUnique`.
3. Keep repository method names generic (`findOne`, `findMany`, `save`, `delete`) rather than naming port methods after specific UI screens or business rules (`findActiveMorningCyclesForToday`, `deleteExpired`). Load or delete through `where` and evaluate domain rules in domain/application services.
4. `delete` takes `DeleteOptions` with a required non-empty `where`. Use `WhereUnique` for one-row deletes and `NonEmptyWhere` when a delete can match many rows, including comparison filters such as `{ expires: { lte: now } }`.
5. Add a focused port method only when the operation is not an entity load or delete (for example, `initializeHousehold` acquiring an advisory lock to seed two seats atomically).
