# Develop#Ddd/StructureFitness

Module composition, placement, and tier dependency checks for Domains under `apps/api/src/domains/`.

## Rules to verify

1. **Module per Domain (and Subdomain):**
   - Every folder `apps/api/src/domains/<domain>/` exposes `<domain>.module.ts` imported by `AppModule` (or a higher-tier Domain module).
   - Every `subdomains/<facet>/` exposes `<facet>.module.ts` imported by its parent module.
2. **Encapsulated providers:**
   - Concrete adapters (`infra/adapters/*.adapter.ts`), driven ports (`domain/ports/*.port.ts`), and internal services stay private to their Domain module unless explicitly required by the composition root (`AppModule` / `setup.ts`).
   - Cross-domain callers consume only exported `application/cqrs/` command/query handlers or pure `domain/contracts/` definitions.
3. **Layer purity:**
   - `domain/**` never imports from `@house/contract`, `application/**`, `infra/**`, `@nestjs/*`, `drizzle-orm`, `pg`, `express`, or AI SDK packages.
   - `application/**` never imports concrete `*.adapter.ts` classes or `drizzle-orm`.
4. **Generic repository ports:**
   - Repository ports use `findOne`, `findMany`, `save`, and `delete({ where })` rather than use-case names such as `deleteExpired`.
   - `health-repository.port.ts` is the multi-aggregate exception (`findManyItems`, `saveCycle`, `deleteCycle({ where })`).
5. **Acyclic tier direction:**
   - `chat` -> `health`, `workout`, `settings`, `previews` (and `import type` from `identity`)
   - `health` -> `settings`, `previews`, `identity`
   - `workout` -> `settings`, `previews`, `identity`
   - `settings` -> `previews`, `identity` (`domain/contracts` / types)
   - `identity` and `previews` -> no product Domains and never each other

## Verification commands

```bash
# Format, Biome lint, and TypeScript compiler checks
pnpm run check

# Full PostgreSQL integration and Nest HTTP suite
pnpm test
```
