# Develop#Ddd/MigrateDomain

End-to-end workflow for extracting or refactoring flat backend files into a bounded-context Domain under `apps/api/src/domains/<domain>/`.

Prefer small, behavior-preserving slices that keep the workspace compiling and passing tests after every step.

## Phases

### 1. Baseline characterization

1. Inspect all callers, contracts in `packages/contract/src/index.ts`, database queries, and error codes/messages owned by the target slice.
2. Run `pnpm test` and add characterization tests in `apps/api/test/` for any uncovered status codes, concurrency edges, or cross-feature invariants before moving code.

### 2. Carve out domain model and ports

1. Create `apps/api/src/domains/<domain>/domain/` with:
   - Domain errors extending `BaseDomainError` (`domain/errors/*.error.ts`)
   - Aggregates, entities, and pure domain services (`domain/aggregates/`, `domain/entities/`, `domain/services/`)
   - Abstract port classes (`domain/ports/*.port.ts`)
2. Keep `domain/` free of NestJS, Drizzle, Express, and vendor SDK imports.

### 3. Build adapters and application services

1. Implement concrete adapters in `infra/adapters/*.adapter.ts` (keeping `toDomain` and `toRecord` private on Drizzle adapters).
2. Implement use-case orchestration in `application/services/*.service.ts` against the abstract ports.
3. Add thin oRPC controllers in `application/controllers/<domain>.orpc.controller.ts` and—only when higher-tier Domains need runtime access—colocated command/query handlers in `application/cqrs/`.

### 4. Wire module and remove legacy code

1. Create `<domain>.module.ts` binding ports to adapters, registering controllers and services, and exporting only cross-domain contracts.
2. Wire `<Domain>Module` into `apps/api/src/app.ts` (and any CLI entrypoints such as `setup.ts`) and delete superseded flat files in the same slice so dead wiring cannot drift.

### 5. Verify

1. Run `Develop#Ddd/DomainDoctor` checks on `apps/api/src/domains/<domain>/`.
2. Run `pnpm run check`, `pnpm test`, and `pnpm run build`.
