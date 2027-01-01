# Develop#Ddd/DomainDoctor

Audit the structure, boundaries, and layer isolation of a Domain in `apps/api/src/domains/<domain>/`.

## Inputs

- **domain** (required): e.g. `identity`, `previews`, `settings`, `health`, or `chat`

## Steps

1. Read the [Domain Driven Architecture guide](../../../../../../documentation/Architecture/Domain%20Driven%20Architecture.md) and the rules in [`.cursor/rules/ddd/`](../../../../../rules/ddd/).
2. Run formatting, lint, and typecheck from the repository root:

   ```bash
   pnpm run check
   ```

3. Verify placement and file naming under `apps/api/src/domains/<domain>/` against [`directory-structure.mdc`](../../../../../rules/ddd/directory-structure.mdc):
   - `<domain>.module.ts` at the Domain root
   - oRPC controllers in `application/controllers/*.orpc.controller.ts`
   - Cross-domain commands/queries with colocated handlers in `application/cqrs/{commands,queries}/`
   - Application services in `application/services/*.service.ts`
   - Driven ports as abstract classes in `domain/ports/*.port.ts` (no `Symbol` DI tokens for Domain ports)
   - Aggregates, entities, pure domain services, and domain errors in `domain/`
   - Concrete adapters in `infra/adapters/*.adapter.ts`
4. Evaluate boundary and layer invariants:
   - `domain/` has zero imports from `@house/contract`, `application/`, `infra/`, `@nestjs/*`, `drizzle-orm`, `pg`, `express`, or vendor SDKs, and places one entity/aggregate per file without `toContract()` methods.
   - Each `*.tool.ts` file in `domains/chat/application/tools/` or `domains/kitchen/application/tools/` exports a single `@ChatTool()` class discovered by `ChatToolRegistryService`.
   - `application/` injects abstract ports and never imports concrete `*.adapter.ts` files.
   - Adapters map database rows exclusively via `private toDomain` / `private toRecord`.
   - Runtime cross-domain imports point strictly downward in the tier DAG (`chat` -> `health` / `workout` / `settings` / `previews`, `health` -> `settings` / `previews` / `identity`, `workout` -> `settings` / `previews` / `identity`, `settings` -> `previews` / `identity`) and use only exported Nest modules, `application/cqrs/` handlers, `domain/contracts/`, or domain errors.
   - Code inside the Domain calls its own services and ports directly rather than its own `application/cqrs/` handlers.
   - Controllers contain no business logic, database queries, or `try`/`catch` blocks.
5. Run the PostgreSQL integration and e2e suite:

   ```bash
   pnpm test
   ```

## Green bar

A Domain is healthy when `pnpm run check` and `pnpm test` pass, all files match `directory-structure.mdc`, `domain/` is pure, adapters encapsulate persistence/vendor details, and cross-domain edges strictly follow the tier DAG.
