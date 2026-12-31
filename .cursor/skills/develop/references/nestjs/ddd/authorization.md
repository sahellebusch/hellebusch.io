# Develop#Ddd/Authorization

How session authentication, seat ownership, and confirmation boundaries work in `@house/api`.
The design is in [guide § Authorization and session scope](../../../../../../documentation/Architecture/Domain%20Driven%20Architecture.md#authorization-and-session-scope), and the local bindings are in [`ddd-bindings.mdc`](../../../../../rules/api/ddd-bindings.mdc).

## Three enforcement layers

1. **HTTP edge guard (`HouseholdAccessGuard`).**
   - Sets `Cache-Control: no-store` on every response.
   - Allows `GET /health` without origin or session headers for container readiness probes.
   - Requires an `Origin` header in `allowedOrigins()` and `Content-Type: application/json` on every other route (`403 Forbidden` otherwise).
   - Allows only `identity.login`, `identity.setupStatus`, and `identity.setup` without a session.
   - Verifies the `household` `httpOnly` cookie session and requires a matching `X-Session-Key` header on every authenticated route except `identity.me` (`401 Unauthorized` otherwise).
2. **Seat-scoped ownership (Domain services).**
   - Member state belongs to fixed seat `1` (`sean`) or `2` (`kelly`).
   - Controllers pass `@MemberSession() session: Session` from the authenticated request; services read and write `session.seat` exclusively and never accept a `seat` or `username` parameter in user-controlled payloads (`z.strictObject` rejects extra keys).
   - Cross-seat reads are explicitly limited to `health.listHouseholdStreaks`, which reads display names via `GetMemberSettingsQuery` and returns only `{ displayName, current, longest }`—never item names, mixes, schedules, or logs—and `workout.listHouseholdCalendar`, which returns household workout-day summaries without the other member's set logs. The exercise library is household-owned; both signed-in members share it.
3. **Preview confirmation boundary (`PreviewsModule` + `ChatModule`).**
   - Configuration changes (`updatePreferences`, `updateReminders`, `saveCycle`, `endCycle`, `saveItem`, `saveMix`) stage a single-use preview bound to `session.key` with a 5-minute TTL and the target entity's current `revision`.
   - Only `chat.decide` (never exposed as an AI tool) can confirm or cancel a staged preview.
   - Confirming from another session/tab (`otherSession.key`), after expiry, after cancellation, or after `revision` advances returns `409 Conflict` without overwriting stored state.

## Adding a new endpoint or cross-seat read

1. Decide whether the route is member-scoped (almost all procedures) or household-summary-scoped.
2. Never add a public route outside `identity` unless explicitly required by initial setup or health checks; update `HouseholdAccessGuard` tests whenever public routing rules are touched.
3. If a future feature introduces records shared selectively across seats, add a Domain resource authorizer at `domains/<domain>/application/authorizers/<resource>.authorizer.ts` that checks existence first and seat policy second before any mutation runs.
4. Keep HTTP status codes and error messages identical when refactoring existing authorization paths; verify with `pnpm test`.
