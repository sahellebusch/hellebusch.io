# Develop#Cqrs

Step-by-step guide for creating explicit cross-domain commands, queries, and handlers in `apps/api`.
The rules live in [`cqrs-patterns.mdc`](../../../../rules/ddd/cqrs-patterns.mdc). The design is in [guide § Cross-domain commands and queries](../../../../../documentation/Architecture/Domain%20Driven%20Architecture.md#cross-domain-commands-and-queries).

## Before you start

Explicit commands and queries are the runtime contract **between** Domains—no external CQRS bus framework is required. Add a command or query only when a higher-tier Domain must invoke a lower-tier Domain. Inside one Domain, controllers and services call application services and ports directly.

| Caller                                     | How it reaches the work                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Code in the same Domain                    | Inject the Domain's application service or driven port directly                                              |
| Code in a higher-tier Domain, calling down | Import the lower Domain's module and inject its exported `*QueryHandler` or `*CommandHandler`                |
| Code in a lower-tier Domain, calling up    | Not permitted; hoist orchestration into a higher-tier Domain                                                 |
| Code in another Domain, same tier          | Not permitted; hoist orchestration up, push shared abstractions down, or merge if sharing one write boundary |

## Create a query

### Step 1: Write the query and its handler in one file

Location: `apps/api/src/domains/<domain>/application/cqrs/queries/<name>.query.ts`.

```typescript
import { Inject, Injectable } from "@nestjs/common";
import { Query } from "../../../../../shared/ddd/cqrs";
import { MemberOccurrenceSyncService } from "../../services/member-occurrence-sync.service";
import { StreakDomainService } from "../../../domain/services/streak.service";

export interface PeptideStreakSummary {
  readonly displayName: string;
  readonly current: number;
  readonly longest: number;
}

export class GetPeptideStreakQuery extends Query<PeptideStreakSummary> {
  readonly seat: number;

  constructor({ seat }: { seat: number }) {
    super();
    this.seat = seat;
  }
}

@Injectable()
export class GetPeptideStreakQueryHandler {
  constructor(
    @Inject(MemberOccurrenceSyncService)
    private readonly sync: MemberOccurrenceSyncService,
    @Inject(StreakDomainService)
    private readonly streaks: StreakDomainService,
  ) {}

  async execute(query: GetPeptideStreakQuery): Promise<PeptideStreakSummary> {
    const aggregate = await this.sync.syncSeat(query.seat);
    const data = aggregate.data;
    const streak = this.streaks.calculatePeptideStreak(data);
    return {
      displayName: data.preferences.displayName,
      current: streak.current,
      longest: streak.longest,
    };
  }
}
```

### Step 2: Register and export the handler

Add `GetPeptideStreakQueryHandler` to both `providers` and `exports` of the owning Domain module (`MemberStateModule`), and keep internal services (`MemberOccurrenceSyncService`, `MemberStateRepositoryPort`) unexported.

### Step 3: Call from a higher-tier Domain

Import `MemberStateModule` in the higher-tier Domain module (`PlatformModule`) and inject `GetPeptideStreakQueryHandler`:

```typescript
const summary = await this.getPeptideStreak.execute(
  new GetPeptideStreakQuery({ seat }),
);
```

## Create a command

### Step 1: Write the command and its handler in one file

Location: `apps/api/src/domains/<domain>/application/cqrs/commands/<name>.command.ts`.

```typescript
import { Inject, Injectable } from "@nestjs/common";
import type { Input, Operation, Preview } from "@house/contract";
import { Command } from "../../../../../shared/ddd/cqrs";
import { MemberSettingsService } from "../../services/member-settings.service";

export class StageMemberPreviewCommand<
  K extends Exclude<Operation, "getSettings">,
> extends Command<Preview> {
  readonly seat: number;
  readonly sessionKey: string;
  readonly operation: K;
  readonly input: Input<K>;

  constructor(props: {
    seat: number;
    sessionKey: string;
    operation: K;
    input: Input<K>;
  }) {
    super();
    this.seat = props.seat;
    this.sessionKey = props.sessionKey;
    this.operation = props.operation;
    this.input = props.input;
  }
}

@Injectable()
export class StageMemberPreviewCommandHandler {
  constructor(
    @Inject(MemberSettingsService)
    private readonly settings: MemberSettingsService,
  ) {}

  execute<K extends Exclude<Operation, "getSettings">>(
    command: StageMemberPreviewCommand<K>,
  ): Promise<Preview> {
    return this.settings.stageOperation(
      { seat: command.seat, key: command.sessionKey },
      command.operation,
      command.input,
    );
  }
}
```

## Handler and service responsibilities

| Responsibility                                                    | CQRS Handler                 | Application service           |
| ----------------------------------------------------------------- | ---------------------------- | ----------------------------- |
| Unpack command/query fields into service input                    | Yes                          | No                            |
| Load aggregates through ports                                     | Simple single-port read only | Yes                           |
| Enforce domain rules via aggregates/domain services               | No                           | Yes                           |
| Return plain serializable data (never live aggregates or DB rows) | Yes                          | Maps or returns domain result |

## Common mistakes

1. Exporting internal Domain services or ports instead of narrow CQRS handlers.
2. Calling your own Domain's CQRS handlers from inside the same Domain.
3. Passing Express `Request` or `Response` objects into commands or queries.
4. Returning raw Drizzle rows or mutable references across Domain boundaries.
