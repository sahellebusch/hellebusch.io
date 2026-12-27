# Develop#Ddd/OrpcApis

How to add or update a Domain-owned, contract-first oRPC procedure in `@house/api`.
The rules live in [`.cursor/rules/ddd/orpc-apis.mdc`](../../../../../rules/ddd/orpc-apis.mdc) and [`.cursor/rules/api/ddd-bindings.mdc`](../../../../../rules/api/ddd-bindings.mdc).

## Workflow

1. **Name the Domain operation.** Choose `<domain>.<operation>` (`regimen.logDose`, `settings.updatePreferences`, `platform.listMyStreaks`) describing the domain intent rather than a UI component.
2. **Define the contract first** in `packages/contract/src/index.ts`:
   - Route: `post("<domain>.<operation>")` (`POST /api/v1/<domain>.<operation>`)
   - Strict Zod schemas (`z.strictObject(...)`) for input and output so unknown fields fail validation with `400`
   - For paginated lists, accept optional `cursor` and `limit` (`z.number().int().min(1).max(100).optional()`) and output `{ items, nextCursor? }`
   - Add the operation to `operations` **only** if `chat` should expose it as an AI tool (read or staged preview); otherwise add it directly to `contract`.
3. **Implement the application service** in `apps/api/src/domains/<domain>/application/services/`:
   - Operate on the authenticated `Session` (`session.seat`, `session.key`).
   - Throw `BaseDomainError` subclasses on broken rules; let `ORPCModule`'s `onError` interceptor translate them to `ORPCError`.
4. **Add the controller method** in `apps/api/src/domains/<domain>/application/controllers/<domain>.orpc.controller.ts`:
   - Class `@Controller()` with no path prefix
   - `@Implement(contract.<operation>)` on the method
   - Delegate directly to one application service call:

   ```typescript
   @Implement(contract.logDose)
   logDose(@MemberSession() session: Session) {
     return implement(contract.logDose).handler(({ input }) =>
       this.regimen.logDose(session, input),
     );
   }
   ```

5. **Register** the controller and service in `<domain>.module.ts`.
6. **Test** over real HTTP in `apps/api/test/`:
   - Happy path response shape
   - Unauthenticated (`401`), wrong origin (`403`), and invalid/extra payload fields (`400`)
   - Domain conflict or validation errors (`400` / `409`)

## Anti-patterns

- `@Post(...)` or `@Get(...)` controllers for product procedures (only operational probes like `GET /health` use plain Nest HTTP decorators).
- Accepting `seat` or `username` in authenticated mutation inputs instead of reading `@MemberSession()`.
- Putting business logic, Drizzle queries, or `try`/`catch` error formatting inside `*.orpc.controller.ts`.
