# Develop#Ddd/OptimizeDomain

Post-migration structural refinement for an existing Domain under `apps/api/src/domains/<domain>/`.

Prefer simple, cohesive modules. Do not split a single consistency boundary into separate Domains or introduce Subdomains prematurely unless internal complexity clearly justifies an isolated Nest module.

## What to evaluate

### 1. Consistency boundaries first

Before splitting services or tables, ask whether two features mutate the same invariant or optimistic revision counter:

- If two features share one atomic write or `revision` (such as preferences and reminders in `settings`, or items, mixes, cycles, occurrences, logs, and history in `health`), keep them inside one Domain behind its repository port (`MemberSettingsRepositoryPort` or `HealthRepositoryPort`) and separate them cleanly via pure domain services and focused application services.

### 2. Misplaced responsibilities

Look for rules or plumbing that leaked across layers:

- Pure date/schedule/streak/history logic sitting in an application service or controller instead of `domain/services/`.
- Drizzle queries or vendor SDK setup leaking into `application/` instead of `infra/adapters/`.
- Internal services or ports exported from `<domain>.module.ts` when no higher-tier Domain should call them directly.

### 3. When to extract a Subdomain

Extract `subdomains/<facet>/<facet>.module.ts` only when a Domain grows large enough that an internal capability has its own ports, adapters, and services that no sibling capability needs directly:

- Give the Subdomain its own `<facet>.module.ts` exporting only its application services.
- Keep controllers, tools, and `application/cqrs/` at the Domain root.
- Coordinate multiple Subdomains from an orchestrating application service at the Domain root.

## Verification after each slice

Run `pnpm run check` and `pnpm test` after each structural refinement and confirm zero contract or behavioral regressions.
