# Develop#NestTesting

How to test `@house/api` (`apps/api`). The test runner is Node's built-in test runner via `tsx` (`pnpm test` runs `tsx --test apps/api/test/*.test.ts`).

## Test layers

- **Domain unit tests:** Exercise pure domain services (`CalendarDomainService`, `RegimenDomainService`, `StreakDomainService`) and domain entities/aggregates (`MemberSettingsAggregate`, `HealthItemEntity`) directly with no database or Nest container required.
- **Adapter & concurrency integration tests:** Exercise Drizzle adapters, advisory-lock setup races, partial household state detection, and optimistic revision locking against real disposable PostgreSQL databases created with `withTestDatabase` / `withUnmigratedTestDb` in `apps/api/test/helpers/postgres.ts` (and adapter seed fixtures in `apps/api/test/helpers/fixtures.ts`).
- **HTTP & oRPC end-to-end tests:** Boot the real Nest application via `createApp(...)` on an ephemeral loopback port (`app.listen(0, "127.0.0.1")`), mock only external LLM inference (`MockLanguageModelV4`), and exercise origin checks, cookies, `X-Session-Key`, `@ChatTool()` auto-discovery, preview staging/confirmation, dose logging, and streaks over real HTTP `fetch`.

## Isolated PostgreSQL test databases

Never run tests against the developer's local `household` database directly:

1. `withUnmigratedTestDb(t)` in `apps/api/test/helpers/postgres.ts` connects to `/postgres`, creates a unique `household_test_<ulid>` database, tracks opened `pg.Pool` instances, and drops the database `WITH (FORCE)` in `t.after(...)`. `withTestDatabase(t)` runs Drizzle migrations on top and returns a `DatabaseConnection`; `withTestStore(t)` in `apps/api/test/helpers/fixtures.ts` wraps `DatabaseConnection` in `TestDatabaseFixture` for adapter-level seed/read assertions without duplicating Nest DI wiring.
2. Always close Nest apps (`t.after(() => app.close())`) so `OnModuleDestroy` hooks release pools cleanly before database teardown.

## Error and contract assertions

1. Assert both HTTP status codes (`200`, `400`, `401`, `403`, `404`, `409`, `429`, `503`) and exact client-visible error messages when business rules reject a request.
2. Verify that rejected or unconfirmed requests leave `revision` and stored settings unchanged.
3. Verify cross-feature invariants—for example, logging a dose in `health` leaves a pending `settings` preview valid, while competing edits to the same domain record reject the stale confirmation with `409` and keep logged doses intact.
