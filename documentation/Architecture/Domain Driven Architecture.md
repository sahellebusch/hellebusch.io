---
tags:
  - reference
  - ddd
  - backend
---

# Domain Driven Architecture

Our backend implements Domain-Driven Design by combining bounded-context ownership from Eric Evans' _Domain-Driven Design_, [Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/), [Layered Architecture](https://en.wikipedia.org/wiki/Multitier_architecture), and NestJS module composition.

**Scope.** This guide covers the NestJS backend service in `apps/api` (`@house/api`) and any future NestJS backend workspaces. The React/Vite client in `apps/web` (`@house/web`) is not in scope; to this guide, it is a caller of the shared contract in `packages/contract` (`@house/contract`).

## Contents

1. [Principles](#principles)
2. [Glossary](#glossary)
3. [Tiers and the call flow](#tiers-and-the-call-flow)
4. [Inside a Domain](#inside-a-domain)
5. [Domain layer](#domain-layer)
6. [Application layer](#application-layer)
7. [Infrastructure layer](#infrastructure-layer)
8. [Inbound adapters](#inbound-adapters)
9. [Between Domains and between services](#between-domains-and-between-services)
10. [Authorization and session scope](#authorization-and-session-scope)
11. [Errors](#errors)
12. [Transactions and optimistic concurrency](#transactions-and-optimistic-concurrency)
13. [Shared DDD primitives](#shared-ddd-primitives)
14. [Verification](#verification)

---

## Principles

- **Start with the business decision: who owns the rule, and what state must stay consistent when it changes?** Each Domain is a bounded context that owns its public contract, its records, and its invariants. Imagine moving a Domain into its own process: if callers would have to rewrite queries or import its internals, the boundary leaks.
- **The monolith is a tool.** NestJS gives us module encapsulation, dependency injection, and PostgreSQL transactions in one process. We use them deliberately instead of paying distributed-systems overhead prematurely.
- **Commands and queries go down.** Runtime calls between Domains form a directed acyclic graph (DAG). Higher-tier Domains invoke lower-tier Domains through explicit commands and queries. Lower-tier Domains never import or learn the vocabulary of higher-tier Domains, and same-tier Domains do not call each other.
- **Business rules live in the domain layer.** Controllers, chat tools, CLI entrypoints, and adapters translate inputs and outputs; they do not make business decisions.
- **Ordinary service calls inside a Domain; explicit contracts across Domains.** Within one Domain, controllers and orchestrators call application services directly. Between Domains, callers use explicit command and query handlers exported at the Domain boundary.

---

## Glossary

**Domain.** A bounded context in `apps/api/src/domains/<domain>/`. It owns its records, its inbound procedures, and its invariants.

**Subdomain.** An optional internal Nest module inside a Domain at `subdomains/<facet>/`. It groups a cohesive internal slice when a Domain grows large, has no public API of its own, and is called only by orchestrators in its parent Domain.

**Tier.** The place of a Domain in the dependency DAG. From top to bottom in `@house/api`: Agent (`chat`), Product (`health`, `workout`, `kitchen`, `chores`), Foundation (`settings`), and System (`identity`, `previews`).

**Layer.** A ring inside a Domain: `domain`, `application`, or `infra`.

**Entity.** An immutable domain object with identity that validates itself on construction (`create`) and returns a new instance on state transitions.

**Aggregate.** A consistency boundary saved atomically under one invariant and version check (for example, `MemberSettingsAggregate` for a household seat's versioned preferences).

**Value object.** An immutable object defined solely by its values rather than identity.

**Domain service.** Pure, I/O-free business logic over domain objects or values (such as calendar phase math, occurrence reconciliation, history diffing, or streak calculation).

**Domain error.** A typed error extending `BaseDomainError` with a stable `snake_case` `code` that maps cleanly to transport errors at the boundary.

**Application service.** A class in `application/services/` that executes a use case: loading state through driven ports, invoking domain logic, and persisting state through ports.

**Port.** An abstract class in `domain/ports/` describing a capability the Domain needs from infrastructure (repositories, password hashing, model providers, session or preview stores). The abstract class doubles as the Nest DI token.

**Adapter.** An edge class. Inbound adapters (`*.orpc.controller.ts`, `*.tool.ts`, CLI scripts, CQRS handlers) call application services. Driven adapters (`*.adapter.ts`) implement driven ports.

**Command and query.** The explicit in-process contract a Domain exposes to higher-tier Domains in `application/cqrs/{commands,queries}/`. Each file pairs a typed request class with its thin `@Injectable()` handler.

---

## Tiers and the call flow

### The rule

Runtime dependencies between Domains form a strict DAG with no cycles:

- A Domain calls only Domains in strictly lower tiers.
- Two Domains in the same tier never call each other. If two same-tier Domains need to coordinate, hoist orchestration into a higher tier, push the shared concept down, or merge them if they share one consistency boundary.
- `import type` is erased at compile time and may cross boundaries when needed, while runtime imports cross boundaries only through a lower Domain's Nest module, `application/cqrs/` contracts, `domain/contracts/` constants, or domain error classes.

```mermaid
flowchart TD
  Chat["chat (agent)"] -->|"settings & health CQRS"| Health["health (product)"]
  Chat -->|"kitchen CQRS"| Kitchen["kitchen (product)"]
  Chat -->|"chores CQRS"| Chores["chores (product)"]
  Chat -->|"settings CQRS"| Settings["settings (foundation)"]
  Chat -->|"preview vault CQRS"| Previews["previews (system)"]
  Health -->|"time zone & display name query"| Settings
  Health -->|"stage preview"| Previews
  Chores -->|"time zone & display names"| Settings
  Chores -->|"stage preview"| Previews
  Health -->|"published seat roster"| Identity["identity (system)"]
  Settings -->|"stage preview"| Previews
  Settings -.->|"default settings contract"| Identity
  Chat -.->|"session type"| Identity
```

### Domains in `@house/api`

| Tier       | Key          | Domain     | Responsibility                                                                                                                                                                                                                                                                       |
| ---------- | ------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Agent      | `agent`      | `chat`     | Guardrails, Grok (`grok-4.7`) tool loop (`SettingsTool` + `HealthTool` + `RegimenTool` + `WorkoutTool`, plus discovered Domain-owned tools such as `KitchenTool` and `ChoresTool`), isolated preview staging, seat-scoped chat transcripts, and `chat.decide` routing across domains |
| Product    | `product`    | `health`   | Peptides and supplements items, mixes, dilution math, cycles, relational occurrence sync, dose logs, history, and personal/household streaks (`health.*`)                                                                                                                            |
| Product    | `product`    | `workout`  | Exercise library, weekly-goal routines, session logs, hold and until-failure sets, and recaps (`workout.*`)                                                                                                                                                                          |
| Product    | `product`    | `kitchen`  | Household recipe book, full-text search, URL and paste import, recipe save previews (`kitchen.*`), and the Domain-owned `KitchenTool` chat adapter                                                                                                                                   |
| Product    | `product`    | `chores`   | Household recurring chores and one-off to-dos, Luxon schedule math, assignment, complete/undo, immediate save/archive (`chores.*`), and the Domain-owned `ChoresTool` chat adapter                                                                                                   |
| Foundation | `foundation` | `settings` | Versioned per-seat `MemberSettingsAggregate` (`preferences` in `member_settings`), Web Push subscriptions, daily check-in sends, and `settings.*` procedures                                                                                                                         |
| System     | `system`     | `identity` | Two-seat household roster, scrypt credentials (`members`), persisted cookie + `X-Session-Key` sessions (`sessions`), atomic setup lock, and request origin/auth guard                                                                                                                |
| System     | `system`     | `previews` | Session-bound, single-use 5-minute TTL preview vault (`StagePreviewCommand`, `PromoteStagedPreviewCommand`, `ConsumePreviewCommand`)                                                                                                                                                 |

Infrastructure concerns without business rules live outside `domains/` in `apps/api/src/modules/` (`database`, `health`) and `apps/api/src/db/` (config, schema, migrations).

---

## Inside a Domain

```mermaid
flowchart LR
  subgraph inbound [Inbound Adapters]
    Controller[oRPC Controller]
    CqrsHandler[CQRS Handler]
    Tool[Chat Tool]
  end
  subgraph app [Application Layer]
    Service[Application Service]
  end
  subgraph dom [Domain Layer]
    Aggregate[Entity / Aggregate]
    DomService[Domain Service]
    Port[Driven Port]
  end
  subgraph infra [Infrastructure Layer]
    Adapter[Drizzle / Memory / Vendor Adapter]
  end
  Controller --> Service
  CqrsHandler --> Service
  Tool --> Service
  Service --> Aggregate
  Service --> DomService
  Service --> Port
  Adapter -.->|"implements"| Port
```

Dependencies point inward:

- `domain/` imports nothing from `@house/contract`, `application/`, `infra/`, NestJS, Drizzle, or vendor SDKs. Application services and `application/mappers/*.mapper.ts` translate between domain state and `@house/contract` wire types.
- `application/` orchestrates `domain/` and depends on abstract `Port` classes, never concrete `Adapter` classes.
- `infra/` implements `domain/ports/` using Drizzle, in-memory stores, crypto/scrypt, or AI SDK providers.

### Folder layout

```text
apps/api/src/
├── main.ts
├── app.ts
├── setup.ts
├── db/                             # env config, Drizzle schema, migrations
├── shared/
│   └── ddd/                        # BaseDomainError, Where/WhereUnique, Command/Query bases
├── modules/                        # infrastructure modules only (database, health)
└── domains/
    └── <domain>/
        ├── <domain>.module.ts
        ├── application/
        │   ├── controllers/        # *.orpc.controller.ts
        │   ├── cqrs/               # explicit cross-domain contracts (Domain root only)
        │   │   ├── commands/       # *.command.ts + @Injectable() handler
        │   │   └── queries/        # *.query.ts + @Injectable() handler
        │   ├── services/           # *.service.ts (and guards where applicable)
        │   ├── tools/              # *.tool.ts (Agent / Domain root only)
        │   └── mappers/            # *.mapper.ts (when needed)
        ├── domain/
        │   ├── aggregates/         # *.aggregate.ts
        │   ├── entities/           # *.entity.ts
        │   ├── value-objects/      # *.value-object.ts
        │   ├── services/           # *.service.ts (pure domain logic, no I/O)
        │   ├── ports/              # *.port.ts (abstract classes as DI tokens)
        │   ├── errors/             # *.error.ts
        │   ├── contracts/          # published constants/schemas/pure helpers
        │   └── types/
        ├── infra/
        │   └── adapters/           # *.adapter.ts
        └── subdomains/             # optional internal facets when a Domain grows
```

### File names

| Kind                          | Suffix                           | Example                                                   |
| ----------------------------- | -------------------------------- | --------------------------------------------------------- |
| Aggregate / entity            | `*.aggregate.ts` / `*.entity.ts` | `MemberSettingsAggregate` / `HealthItemEntity`            |
| Value object                  | `*.value-object.ts`              | `CycleWindowValueObject`                                  |
| Domain error                  | `*.error.ts`                     | `StaleSettingsRevisionError` / `StaleHealthRevisionError` |
| Driven port                   | `*.port.ts`                      | `MemberSettingsRepositoryPort` / `HealthRepositoryPort`   |
| Driven adapter                | `*.adapter.ts`                   | `DrizzleMemberSettingsAdapter` / `DrizzleHealthAdapter`   |
| Application or domain service | `*.service.ts`                   | `HealthService` / `CalendarDomainService`                 |
| Command or query with handler | `*.command.ts` / `*.query.ts`    | `StageHealthPreviewCommand` / `GetMemberSettingsQuery`    |
| oRPC controller               | `*.orpc.controller.ts`           | `HealthOrpcController` / `SettingsOrpcController`         |
| Tool                          | `*.tool.ts`                      | `SettingsTool` / `HealthTool` / `RegimenTool`             |

---

## Domain layer

### Entities and aggregates

- Constructors are private; `static create(props)` validates invariants (with Zod `safeParse` where appropriate) and throws `ValidationError` on invalid state.
- Fields on entities and aggregates are `readonly`, and returned snapshots are defensive copies so callers cannot mutate state behind the aggregate's back.
- State transitions live on the aggregate or pure domain services and return a new immutable instance rather than mutating inputs in place.
- Keep one aggregate or entity per transactional consistency boundary. `MemberSettingsAggregate` owns per-seat `preferences` under one optimistic `revision`, while `health` owns relational entities (`HealthItemEntity`, `HealthMixEntity`, `HealthCycleEntity`) with per-row revisions so logging a dose never invalidates an open preferences preview.

### Domain services

Pure multi-concept calculations with zero I/O belong in `domain/services/`:

- Calendar math, cycle phase (`upcoming`, `on`, `ending`, `off`, `ended`), due-date matching, and local ISO timestamps (`CalendarDomainService`).
- Occurrence materialization, dose logging/skipping/correction, vial depletion, and `Today` projection (`RegimenDomainService`).
- Configuration validation and diff preview construction (`SettingsConfigurationDomainService`, `HealthConfigurationDomainService`).
- Peptide and supplement streak computation (`StreakDomainService`).

### Driven ports

- Ports are `abstract class` definitions in `domain/ports/`. Use the abstract class itself as the NestJS provider token (`{ provide: MemberSettingsRepositoryPort, useClass: DrizzleMemberSettingsAdapter }`) rather than `Symbol` tokens.
- Ports speak domain aggregates, entities, and typed options (`Where`, `WhereUnique`, `NonEmptyWhere`), never Drizzle row types or vendor wire payloads. Repository deletes use `delete({ where })` rather than use-case method names such as `deleteExpired`.

---

## Application layer

### Application services

- Application services live in `application/services/`.
- Every inbound adapter (controller, CQRS handler, chat tool, CLI script) delegates to an application service.
- Services perform I/O exclusively through their Domain's ports and reach lower-tier Domains through exported CQRS handlers.

### Cross-domain commands and queries

- Add a command or query in `application/cqrs/{commands,queries}/` **only** when another Domain needs to call into this Domain. Do not wrap internal intra-domain calls in CQRS boilerplate.
- Place each `Command` or `Query` class and its thin `@Injectable()` handler in the same file, register the handler in the owning Domain module's `providers`, and export the handler from that module.
- Handlers stay thin: they unpack the command/query, call one application service (or perform one port read), and return plain serializable data—never a live mutable object or database row.

### Chat tools

- Chat tools live in `domains/chat/application/tools/*.tool.ts`, except `KitchenTool`, which lives in `domains/kitchen/application/tools/kitchen.tool.ts`, and `ChoresTool`, which lives in `domains/chores/application/tools/chores.tool.ts`. Each `*.tool.ts` file exports a single `@ChatTool()` class, which `ChatToolRegistryService` auto-discovers via Nest `DiscoveryModule`. Shared `@ChatTool()` helpers live in `src/shared/`.
- Tools expose only explicitly opted-in operations (`operations` in `@house/contract`): reading the signed-in member's settings, relevant regimen facts, workout facts, household recipe book, chores, and to-dos; staging previews; and immediate chores writes.
- Exception: Grok native `web_search` is attached from `ChatModelPort.searchTools()` because it is provider-executed. It is not a household contract operation, and wrapping it as a local chat tool drops the search details the model needs.
- Authentication (`identity.*`), immediate dose mutations (`health.logDose`, `health.skipDose`, `health.correctLog`), and preview confirmation (`chat.decide`) are never registered as model tools.
- Chat stages previews against an isolated staging key. Bounded read and clarification steps return safe results to the model; at most one validated proposal is promoted to the member's live session key. Only the member's confirmation can commit it.

---

## Infrastructure layer

### Driven adapters

- Adapters live in `infra/adapters/`, implement one port each, and stay unexported from the Domain module unless an infrastructure bootstrap requires it.
- Drizzle adapters translate between domain tables and domain objects via `private toDomain(record)` and `private toRecord(aggregate)`. Raw Drizzle rows never leave the adapter.
- Vendor adapters (such as `XaiChatModelAdapter` for Grok `grok-4.7` and `ScryptPasswordHasherAdapter` for `@nestjs/authentication`) isolate third-party SDK specifics behind domain ports.

### Table ownership

Each PostgreSQL table in `apps/api/src/db/schema.ts` has a single owning Domain:

- `identity` owns `members` (`seat`, `password`) and `sessions` (`token_hash`, `session_key`, `seat`, `expires`), plus one-time two-seat initialization under PostgreSQL transaction advisory lock `7_812_001`.
- `settings` owns `member_settings` (`seat`, `preferences`, `revision`), `push_subscriptions`, and `checkin_sends`, lazily materializing roster defaults for provisioned seats and committing updates with `WHERE seat = $1 AND revision = $2`.
- `health` owns `health_items`, `health_mixes`, `health_cycles`, `health_occurrences`, `health_dose_logs`, and `health_history`.
- `workout` owns `workout_preferences`, `workout_exercises`, `workout_routines`, `workout_routine_groups`, `workout_routine_exercises`, `workout_sessions`, `workout_session_groups`, `workout_session_exercises`, `workout_set_logs`, `workout_activity_logs`, `workout_personal_records`, and `workout_history`.
- `kitchen` owns `kitchen_recipes`. The recipe book is household-owned, like `workout_exercises`.
- `chores` owns `chores`, `chore_completions`, and `todos`. The chores board and to-do list are household-owned the same way.
- `chat` owns `chat_conversations` and `chat_turns`, listing, reopening, and renaming only the signed-in seat’s transcripts.
- `previews` never touches Drizzle directly.

---

## Inbound adapters

### oRPC controllers

Product and query APIs are contract-first oRPC procedures defined in `packages/contract/src/index.ts` (`POST /api/v1/<domain>.<action>`):

1. Define inputs, outputs, and literal route paths in `@house/contract` first.
2. Implement Domain procedures in `domains/<domain>/application/controllers/<domain>.orpc.controller.ts` using `@Controller()` with no path prefix and `@Implement(contract.<operation>)` per procedure.
3. Keep controller methods thin: extract `@MemberSession()` (or `@Req()`/`@Res()` for cookie login/logout) and delegate to one application service method. Do not put business rules, database queries, or `try`/`catch` blocks in controllers.
4. Operational probes such as `GET /health` use a thin Nest HTTP controller in `modules/health/`.

---

## Between Domains and between services

| Cross-domain usage                                                                           | Permitted |
| -------------------------------------------------------------------------------------------- | --------- |
| Inject an exported `*CommandHandler` or `*QueryHandler` from a lower-tier Domain             | Yes       |
| Import a lower-tier Domain's Nest `@Module`                                                  | Yes       |
| Read pure constants/schemas from `<lower>/domain/contracts/**`                               | Yes       |
| `import type` across Domains                                                                 | Yes       |
| Runtime import of another Domain's services, ports, aggregates, domain services, or adapters | No        |
| Same-tier or upward runtime imports between Domains                                          | No        |

Between deployables (`apps/api` and `apps/web`), code never crosses app boundaries directly; both apps share only workspace packages (`@house/contract` and `@house/ui`).

---

## Authorization and session scope

`@house/api` serves a private two-person household (`seat` 1 and `seat` 2) rather than multi-tenant RBAC:

1. **Origin and content-type gate (`HouseholdAccessGuard`).** Every request except `GET /health` must come from `allowedOrigins()` and send `Content-Type: application/json`. Responses set `Cache-Control: no-store`.
2. **Public route allowlist.** Only `identity.login`, `identity.setupStatus`, and `identity.setup` bypass session authentication.
3. **Session and tab binding.** Authenticated routes require a valid, non-expired `household` `httpOnly` cookie session stored in PostgreSQL, and every authenticated route except `identity.me` also requires a matching `X-Session-Key` header so a stale browser tab cannot act under another member's cookie. Sessions last 24 hours and remain valid across API restarts.
4. **Seat ownership.** Member-scoped services always operate on `session.seat` from the authenticated request—never a seat or username supplied in a payload or chat prompt. Cross-seat reads are limited to `health.listHouseholdStreaks`, which exposes only `{ displayName, current, longest }` per seat (reading display names via `GetMemberSettingsQuery`), and `workout.listHouseholdCalendar`, which exposes household workout-day summaries (`displayName`, date, title, volume or duration) without the other member's set logs. The exercise library (`workout_exercises`) is household-owned: both signed-in members list and save the same catalog. The recipe book (`kitchen_recipes`) is household-owned the same way. Household chores (`chores`, `chore_completions`, `todos`) are household-owned: both members share one board, `owner_seat` is assignment, and complete/assign never take a seat from the payload. Routines, sessions, set logs, records, and history stay seat-scoped.
5. **Confirmation boundary.** Configuration mutations (`settings.updatePreferences`, `health.saveCycle`, `health.endCycle`, `health.saveItem`, `health.saveMix`, `workout.saveExercise`, `workout.saveRoutine`, `workout.updatePreferences`, `kitchen.saveRecipe`) stage a single-use, session-bound preview expiring in 5 minutes in `previews`. Only `chat.decide` commits a preview, and stale entity `revision` numbers fail closed with `CONFLICT`. Push subscription writes, dose logs, and chores save/archive/complete/undo/assign writes are immediate and session-scoped.

---

## Errors

- Domain and application code throws typed errors extending `BaseDomainError` from `apps/api/src/shared/ddd/domain-error.ts`, each with a stable `snake_case` `code`, optional `metadata`, and `cause` chaining.
- Never include passwords, setup tokens, session cookies, or raw secret values in error messages or metadata.
- The global oRPC error interceptor translates `BaseDomainError` subclasses (`ValidationError`, `UnauthorizedDomainError`, `ResourceConflictError`, `RateLimitExceededError`, `EntityNotFoundError`, etc.) to the exact `ORPCError` code and client-visible message expected by `@house/web`. HTTP guard failures continue to raise Nest `ForbiddenException` (403) and `UnauthorizedException` (401).

---

## Transactions and optimistic concurrency

- **Provisioning transaction.** Initial household setup runs inside a PostgreSQL transaction guarded by `pg_advisory_xact_lock(7_812_001)` so concurrent setup attempts serialize cleanly: one succeeds, partial state raises `PartialHouseholdStateError`, and repeat setup raises `HouseholdAlreadyConfiguredError`.
- **Domain-scoped optimistic concurrency.** `settings` commits `member_settings` with `WHERE seat = $seat AND revision = $expectedRevision` (`StaleSettingsRevisionError`), while `health` commits items and cycles against their own row `revision` (`StaleHealthRevisionError`). Logging a dose in `health` does not clobber a pending preferences preview in `settings`, while competing edits to the same record reject the stale confirmation with `409 CONFLICT`.
- **Relational occurrence reconciliation.** `health_occurrences` enforces a unique slot `(seat, kind, cycle_name, due_on, time)` with `ON CONFLICT DO NOTHING` and conditional `status = 'due'` missed transitions so concurrent `getToday`, `listHistory`, and streak reads reconcile idempotently inside PostgreSQL transactions.

---

## Shared DDD primitives

Shared backend DDD building blocks live locally in `apps/api/src/shared/ddd/` (no separate workspace package is needed while `@house/api` is the sole backend):

- `BaseDomainError` and standard subclasses (`ValidationError`, `DomainInvariantViolationError`, `EntityNotFoundError`, `UnauthorizedDomainError`, `ForbiddenOperationError`, `ResourceConflictError`, `RateLimitExceededError`, `ExternalServiceError`) plus `toOrpcError` translation.
- `BaseEntity` / immutable aggregate helpers.
- Repository selector types: `OneOf<T>`, `Where<TFields>`, `WhereUnique<TMap>`, `Comparison<T>`, `NonEmptyWhere<TFields>`, and `DeleteOptions<TWhere>` for typed port `findOne`, `findMany`, and `delete` options.
- Lightweight `Command<TResult>` and `Query<TResult>` base classes for explicit cross-domain contracts in `application/cqrs/`.

---

## Verification

Run verification from the repository root:

- `pnpm run check` — Prettier formatting check, Biome lint, and TypeScript typecheck across `@house/api`, `@house/web`, `@house/contract`, and `@house/ui`.
- `pnpm run build` — Full workspace typecheck and production Vite client bundle.
- `pnpm test` — Isolated disposable PostgreSQL integration and HTTP end-to-end tests across `apps/api/test/*.test.ts`.
