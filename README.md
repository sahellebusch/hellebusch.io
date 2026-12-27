# Hellebusch household chat

A private household app for two people. Signed-in members can track peptide items, dilution arithmetic, mixes, dose logs, history, on/off cycles, and a shared `regimen.peptide` streak. Chat can read or propose changes to named schedules, peptide items, mixes, reminder rules, a display name, a clock format and a time zone. It does not recommend treatment or send notifications.

## Run locally

Use Node 22.24+, npm, and Docker Compose from the repository root. Local data lives in Postgres. Do not commit secrets.

1. Run `npm ci`.
2. Copy `.env.example` to `.env`. Put `XAI_API_KEY` in that gitignored file if you want chat. Peptide screens work without the key. If the key is missing, chat returns a clear error and saves nothing.
3. Start Postgres with `docker compose up -d`.
4. Apply migrations with `npm run db:migrate`.
5. Run `npm run setup` once in a private terminal. Enter and confirm **different** passwords of 15–256 characters for Sean Hellebusch (`sean`) and Kelly Hellebusch (`kelly`). Input is hidden. Use a password manager; there are no default passwords, recovery links or public registration.
6. Run `npm run dev` and open **http://localhost:5173** (not the numeric IP). Sign in with your username and password.

Required local env:

- `DATABASE_URL` — optional locally. Defaults to `postgres://hellebusch:hellebusch@127.0.0.1:5432/hellebusch`, matching Compose.
- `XAI_API_KEY` — required only for chat. Keep it in `.env`.

Setup stores only salted scrypt hashes in Postgres. It preserves existing settings for the same two seats, creates any missing seat and refuses to overwrite existing passwords. Changing a display name in chat does not change a username.

Both servers bind to loopback. Use localhost in a browser that supports Secure cookies on localhost. The Nest server runs on port 3000 behind Vite. Compose keeps Postgres on port 5432.

## Hosted setup

This change is for local development. Do not deploy it until production Postgres is planned. The live Railway app stays on its current setup until that review.

On the current Railway app, the same process serves the website and API. Set `APP_ORIGIN` to the public HTTPS origin, mount a volume for SQLite, and set `SETUP_TOKEN`. Add `XAI_API_KEY` as a variable on the `web` service in the `Hellebusch.io` Railway project, production environment. Open the site once, enter that token, and choose the two household passwords. Do not put passwords, the setup token, or the Grok key in the repository. Chat does not need Ollama on Railway or on a member’s machine. Peptide screens work independently of chat. Sessions stay in memory and reset on restart. An installable PWA and Web Push remain out of scope for this slice. Cycle-off reminders appear on Today; push delivery can wait.

## Try chat

Use one request per message. Select **Prompt ideas** to start with an editable example. When setting a calendar boundary, include the exact date as `YYYY-MM-DD`; the tool can only use dates included in the message. Confirm or cancel a preview before asking for another change.

- `Show my settings`
- `Save peptide Morning Blend 500 mcg`
- `Save mix for Morning Blend 10 mg in 2 ml`
- `Schedule Morning on Mon, Wed, Fri at 8 am and 5 pm`
- `Set Morning to 5 days on, 2 days off`
- `Schedule Evening every 2 days at 18:00 starting 2027-01-01 until 2027-03-31`
- `Move Morning to 7:30 am` (replaces that schedule’s list of times)
- `Set Morning to continuous`, `Set Morning to no end date`, `End schedule Morning`
- `Turn on missed dose reminders`, `Turn off cycle ending reminders`, `Turn on all reminders`
- `Call me Avery`, `Set my time zone to America/Denver`, `Use a 24-hour clock`

These are examples, not a command syntax. A Vercel AI SDK `ToolLoopAgent` sends the current message and tool schemas to Grok (`grok-4.7`). Grok chooses one settings tool and supplies arguments. The SDK can retry a malformed tool call once, then stops after a successful tool result or a service refusal. No previous chat, member identity, saved settings or successful tool results are fed back to the model. Do not enter account secrets in chat.

Review the proposed fields carefully: a request can be misunderstood. The app displays server-crafted replies and validated results, never generated advice. Writes still wait for confirmation. If `XAI_API_KEY` is missing or Grok is unavailable, confirmed data is unaffected and the settings pages still work.

## Boundaries

- `packages/contract` defines strict Zod inputs/outputs and literal `POST /api/v1/domain.action` routes for oRPC. `apps/api` implements them with Nest `@Implement`. The client in `apps/web` uses an OpenAPI Link repository, TanStack Router and Query, view models, and shared shadcn components from `packages/ui`.
- The Nest guard checks browser origin and the member session. Only `identity.login` is public. The server maps the two fixed usernames to seats, Postgres constrains seat numbers, and the API limits sign-in attempts to five per minute across the household. There is no signup, third account, or alternate login provider.
- `@ChatTool` explicitly opts methods into the AI SDK tool set. The input and output schemas come from the corresponding contracts. Both transports call the same service with the authenticated session, never a member ID from text or a request body. Auth and confirmation are not tools.
- Writes stage a server-side proposal. Only `chat.decide` with its ID and a boolean can commit it. The proposal is session-bound, single-use, expires after five minutes, and becomes invalid on a newer proposal or settings revision. Sessions expire after 24 hours or API restart. Chat history stays in memory in the current page; reload clears it, but confirmed settings persist.

## Checks

`npm test` uses generated test passwords and the Compose Postgres database `hellebusch_test`. Start Postgres with `docker compose up -d` before tests. Chat tests replace Grok with `MockLanguageModelV4` from `ai/test`, and one test checks the missing-key error. Tests cover both logins, third-account rejection, rate limiting, isolation, input validation, tool discovery, SDK correction, preview/confirmation, cancellation, stale writes, replay and logout over real Nest HTTP routes. `npm run build` type-checks the workspaces and builds the Vite client. `npm run lint` checks formatting.
