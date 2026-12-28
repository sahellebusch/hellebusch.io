# Develop#RepositoryQueryTypes

How repository ports (`apps/api/src/domains/**/domain/ports/*.port.ts`) type their read and lookup options.
The shared types live in `apps/api/src/shared/ddd/repository-query.types.ts`. The rule is in [`services-and-ports.mdc`](../../../../rules/ddd/services-and-ports.mdc).

## Available types

| Type                | Purpose                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `Where<TFields>`    | Multi-field filter object where every filter property is optional       |
| `WhereUnique<TMap>` | Single-record lookup requiring **exactly one** unique key from `TMap`   |
| `OneOf<T>`          | Discriminated union enforcing that exactly one key from `T` is supplied |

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
3. Keep repository method names generic (`findOne`, `findMany`, `save`) rather than naming port methods after specific UI screens or business rules (`findActiveMorningCyclesForToday`). Load the aggregate generically and evaluate domain rules in domain/application services.
4. Add a focused port method only when the operation is not an entity load (for example, `initializeHousehold` acquiring an advisory lock to seed two seats atomically).
