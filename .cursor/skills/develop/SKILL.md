---
name: develop
description: >
  Launchpad for writing or refactoring code in hellebusch.io (@house/api, @house/web,
  @house/contract, @house/ui). Load before modifying apps/api or packages/contract so
  NestJS Domains, ports, Drizzle adapters, explicit cross-domain commands/queries,
  session-scoped authorization, oRPC procedures, and PostgreSQL integration tests follow
  repo conventions.
---

# Develop

Launchpad for backend and contract development in `hellebusch.io`. Pick the topic that matches your task and load only the references you need.

To reference explicitly: **`Develop#Topic`**, for example **`Develop#Cqrs`** or **`Develop#Ddd/DomainDoctor`**.

## Architecture and binding rules

- Target architecture: [Domain Driven Architecture](../../../documentation/Architecture/Domain%20Driven%20Architecture.md)
- Shared DDD rules: [`.cursor/rules/ddd/`](../../rules/ddd/)
- `@house/api` bindings: [`.cursor/rules/api/ddd-bindings.mdc`](../../rules/api/ddd-bindings.mdc)

## NestJS and `@house/api` (`apps/api`, `packages/contract`)

| Topic                  | Reference                                                                                  | Use when                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `Ddd`                  | [references/nestjs/ddd.md](references/nestjs/ddd.md)                                       | Authoring, diagnosing, or migrating Domains/Subdomains, oRPC APIs, or session/resource access            |
| `RepositoryQueryTypes` | [references/nestjs/repository-query-types.md](references/nestjs/repository-query-types.md) | Designing typed `Where` / `WhereUnique` / `delete({ where })` options on repository ports                |
| `Cqrs`                 | [references/nestjs/cqrs.md](references/nestjs/cqrs.md)                                     | Adding explicit cross-domain commands, queries, and handlers, or deciding between service vs. CQRS calls |
| `DrizzleAdapters`      | [references/nestjs/drizzle-adapters.md](references/nestjs/drizzle-adapters.md)             | Building or updating Drizzle repository adapters, row mapping, and optimistic concurrency                |
| `NestTesting`          | [references/nestjs/testing.md](references/nestjs/testing.md)                               | Writing unit, PostgreSQL adapter integration, and HTTP oRPC tests with `node:test`                       |

## Verification commands

Never take control of the computer when building. Always print a QA test plan instead. Follow [qa-test-plan](../qa-test-plan/SKILL.md).

Run from the repository root:

- `pnpm run check` — Prettier format check, Biome lint, and TypeScript typecheck
- `pnpm test` — PostgreSQL integration and HTTP e2e suite (`tsx --test apps/api/test/*.test.ts`)
- `pnpm run build` — Full workspace typecheck and Vite production build
- `pnpm run db:generate -- --name <snake_case_name>` — Generate a named SQL migration in `apps/api/drizzle` from `apps/api/src/db/schema.ts`
- `pnpm run db:check-migrations` — Fail if any migration is unnamed, unnumbered, or uses a Drizzle default name
- `pnpm run db:migrate` — Apply pending Drizzle migrations
