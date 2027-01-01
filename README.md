# Hellebusch household chat

A private household app for two people. Signed-in members can track peptide and supplement items, peptide dilution arithmetic and mixes, dose logs, history, on/off cycles, shared `health.peptide` and `health.supplement` streaks, a workout manager with an exercise library, weekly-goal routines, session logs, and weekly recaps, and a shared Kitchen recipe book. Chat can answer ordinary questions and can also read or propose changes to named schedules, peptide or supplement items, mixes, workouts, recipes, a display name, a clock format and a time zone. It does not recommend treatment. After you enable notifications, the app sends two daily check-ins at 9:00 AM and 7:00 PM in your time zone asking you to log today’s actions.

## Toolchain

`mise.toml` pins Node `26.15.1` and pnpm `10.34.10`. Run `mise install` and `pnpm install` from the repository root (`prepare` installs the Lefthook `pre-commit` hook locally and skips it in Docker/CI). Biome handles JS/TS linting, Prettier handles formatting, Turborepo runs the local dev tasks with its terminal UI, and `portless` (`portless.json`) routes those servers to named `.localhost` URLs without hardcoded port collisions.

## Run locally

Docker Compose runs PostgreSQL 17 locally on loopback (`127.0.0.1:5432` by default). API configuration and secrets live solely in `apps/api/.env` (from `apps/api/.env.example`), isolated from `apps/web` and root Docker Compose. Set `XAI_API_KEY` in `apps/api/.env` before `pnpm run dev` if you want live Grok chat. Do not commit secrets. If the key is missing, chat returns a clear error and saves nothing while peptide screens continue to work.

1. Start PostgreSQL and apply versioned Drizzle migrations:
   ```sh
   pnpm run db:up
   pnpm run db:migrate
   ```
2. Run `pnpm run setup` once in a private interactive terminal. Enter and confirm **different** passwords of 15–256 characters for Sean Hellebusch (`sean`) and Kelly Hellebusch (`kelly`). Input is hidden. Use a password manager; there are no default passwords, recovery links or public registration.
3. Run `pnpm run dev` and open **http://hellebusch.localhost:1355**. Turbo’s TUI shows `@house/api` and `@house/web` logs separately; press `m` for keybinds, `j`/`k` to switch tasks, and `i` to interact with a task. To run one server in its own terminal, use `pnpm run dev:api` or `pnpm run dev:web`. Sign in with your username and password.

To wipe the local database and start over, stop `pnpm run dev`, then run `pnpm run reset` in a private interactive terminal. That stops the Portless proxy, deletes the `postgres_data` volume, starts PostgreSQL, applies migrations, prompts for both household passwords again, and starts `pnpm run dev`.

Setup stores salted scrypt password hashes in the `members` table in PostgreSQL, constrained to seats `1` and `2`, while domain-owned tables (`sessions`, `member_settings`, `push_subscriptions`, `checkin_sends`, `health_items`, `health_mixes`, `health_cycles`, `health_occurrences`, `health_dose_logs`, `health_history`, `chat_conversations`, `chat_turns`, `workout_preferences`, `workout_exercises`, `workout_routines`, `workout_routine_groups`, `workout_routine_exercises`, `workout_sessions`, `workout_session_groups`, `workout_session_exercises`, `workout_set_logs`, `workout_progression_suggestions`, `workout_activity_logs`, `workout_personal_records`, `workout_history`, `kitchen_recipes`) store signed-in sessions, member settings, notification subscriptions, health records, chat transcripts, workout records, and the household recipe book. It provisions both seats atomically and refuses to overwrite existing passwords. Changing a display name in chat does not change a username.

`turbo dev` starts each package `dev` script, and that script is `portless`. Portless assigns random loopback ports (`4000–4999`) behind stable named routes: **http://hellebusch.localhost:1355** (`apps/web`) and **http://api.hellebusch.localhost:1355** (`apps/api`). The underlying commands stay in `dev:app` if you need to run a server without the proxy. Inspect active routes anytime with `pnpm run routes` (`portless list`) and stop the proxy with `pnpm run proxy:stop`. Use `pnpm run db:down` to stop Compose without deleting the `postgres_data` volume. Use `pnpm run reset` to delete that volume and start from a fresh local database. After editing `apps/api/src/db/schema.ts`, generate a named migration with `pnpm run db:generate -- --name add_health_cycles`; unnamed or Drizzle-default names fail `pnpm run db:check-migrations`.

### Rehearse split containers locally

To build and test the production Caddy `web` image and private Nest `api` image together against Compose PostgreSQL:

```sh
SETUP_TOKEN=change-me pnpm run stack:up
```

Open **http://localhost:8080** (or set `WEB_PORT` and `STACK_APP_ORIGIN`). Stop the container stack with `pnpm run stack:down`.

## Hosted setup (Railway split services)

Project infrastructure lives in [`.railway/railway.ts`](.railway/railway.ts). After `pnpm install`, preview and apply it with `railway config plan` and `railway config apply`. Deploy from the repository root into a Railway project with three services:

- **`postgres`** — private persistent PostgreSQL service with daily and weekly backups.
- **`api`** — private NestJS service (`apps/api/Dockerfile`, 1 replica). Runs `pnpm run db:migrate` as its pre-deploy command before `/health` readiness checks. Binds dual-stack `::` on `PORT` for Railway private networking. Set only on `api`:
  - `DATABASE_URL` referencing the private Postgres URL
  - `APP_ORIGIN` set to `https://hellebusch.io,https://www.hellebusch.io` (comma-separated; include the Railway HTTPS origin while proving a generated domain)
  - `SETUP_TOKEN` set temporarily for one-time initial password provisioning, then removed once configured
  - `XAI_API_KEY` (optional, enables Grok chat)
  - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (optional, enables the 9:00 AM and 7:00 PM daily check-in notifications)
- **`web`** — public Caddy service (`apps/web/Dockerfile`, health check `/healthz`). Serves static Vite assets, proxies `/api/*` unchanged to `API_UPSTREAM` (`http://${{api.RAILWAY_PRIVATE_DOMAIN}}:3000`; `${{api.PORT}}` is empty as a Railway reference), and reserves SPA `index.html` fallback for frontend routes. The live custom domain is `hellebusch.io`. Add `www.hellebusch.io` too when the Railway plan allows a second custom domain. Give `web` only `API_UPSTREAM`, never database or API secrets.

Sessions persist in PostgreSQL for 24 hours and survive API restarts. Pending previews and sign-in rate limits live in memory on the single `api` replica and reset on restart. Move remaining in-memory state to shared storage before scaling `api` horizontally.

## Try chat

Talk naturally, for example: `starting selank today at 200mcg in the morning`. Morning means 9:00 AM and evening means 7:00 PM unless you give a clock time. The assistant can look up your saved regimen, ask for a missing peptide periodicity, and carry your details into the next turn. New peptide schedules always confirm how often they repeat before review. When setting a calendar boundary, include the exact date as `YYYY-MM-DD`. Review the proposed change and confirm or cancel before it is saved.

- `Show my settings`
- `Save peptide Morning Blend 500 mcg`
- `Save mix for Morning Blend 10 mg in 2 ml`
- `Schedule Morning on Mon, Wed, Fri at 8 am and 5 pm`
- `Set Morning to 5 days on, 2 days off`
- `Schedule Evening every 2 days at 18:00 starting 2027-01-01 until 2027-03-31`
- `Move Morning to 7:30 am` (replaces that schedule’s list of times)
- `Set Morning to continuous`, `Set Morning to no end date`, `End schedule Morning`
- `Call me Avery`, `Set my time zone to America/Denver`, `Use a 24-hour clock`
- `What's in the recipe book?`, `Open the lemon pasta`, `What should we make with chicken?`
- `Import https://example.com/lemon-pasta`, then `Save that recipe`
- Paste a recipe photo, or ask `What's in this photo?`

These are examples, not a command syntax. Ordinary questions get a normal chat reply. A Vercel AI SDK `ToolLoopAgent` sends the current message, attached photos, recent turns from the saved conversation, and the available tool schemas to Grok (`grok-4.7`). The assistant can read the signed-in member's settings, relevant regimen details, workouts, and the household recipe book, import a pasted recipe link, recipe text, or recipe photo, search the web for current public facts, then answer or prepare a change. While a turn is running, chat streams the model's thinking and tool steps, then the reply. Read results and safe validation feedback return to the model so it can ask a useful follow-up. Each turn allows at most one staged change. Confirmation handles and commit operations are never model tools. Do not enter account secrets in chat.

Review the proposed fields carefully: a request can be misunderstood. Preview cards come from validated application results, while the assistant supplies the conversational reply. Writes still wait for confirmation. If `XAI_API_KEY` is missing or Grok is unavailable, confirmed data is unaffected and the settings pages still work.

## Boundaries

- `packages/contract` defines strict Zod inputs/outputs and literal `POST /api/v1/domain.action` routes for oRPC. `apps/api` implements them with Nest `@Implement`. The client in `apps/web` uses an OpenAPI Link repository, TanStack Router and Query, view models, and shared shadcn components from `packages/ui`.
- Inside `apps/api`, code follows the [Domain Driven Architecture guide](documentation/Architecture/Domain%20Driven%20Architecture.md), the binding rules in [`.cursor/rules/ddd/`](.cursor/rules/ddd/) and [`.cursor/rules/api/ddd-bindings.mdc`](.cursor/rules/api/ddd-bindings.mdc), and the procedures in [`.cursor/skills/develop/SKILL.md`](.cursor/skills/develop/SKILL.md). Domains (`identity`, `previews`, `settings`, `health`, `workout`, `kitchen`, `chat`) own their ports, adapters, pure domain rules, relational tables, and thin oRPC controllers, communicating across tiers only through explicit commands and queries.
- The Nest guard checks browser origin and the member session. Only `identity.login`, `identity.setupStatus` and `identity.setup` are public. The server maps the two fixed usernames to seats, PostgreSQL constrains seat numbers, and the API limits sign-in and setup attempts to five per minute across the household. There is no signup, third account, or alternate login provider.
- Chat explicitly registers the allowed `settings.*`, `health.*`, `workout.*`, and `kitchen.*` read and preview operations from `@house/contract` as AI SDK tools, plus Grok web search for current public facts. `chat.stream` sends thinking, tool, and reply events while a turn runs; `chat.send` still returns the finished reply. Both endpoints save the finished turn to the signed-in member’s transcript. `chat.listConversations` and `chat.getConversation` reopen those saved chats. `chat.renameConversation` changes a saved chat’s title. Both direct oRPC calls and chat tools invoke `settings`, `health`, `workout`, and `kitchen` with the authenticated session seat, never a member ID from text or a request body. Auth, dose logging, set logging, and confirmation are not tools. Workout volume suggestions and recipe paste or photo structuring use domain-owned Grok adapters and the same `XAI_API_KEY`. Chat turns can include up to four JPEG, PNG, or WebP photos. The recipe book (`kitchen_recipes`) is household-owned, like the workout exercise library.
- Configuration writes stage a server-side proposal. Only `chat.decide` with its ID and a boolean can commit it. The proposal is session-bound, single-use, expires after five minutes, and becomes invalid on a newer proposal or settings revision. Sessions persist in PostgreSQL, expire after 24 hours, and survive API restarts. Saved chat transcripts persist in PostgreSQL, can be reopened after reload, and can be renamed from the sidebar; pending previews still expire with the in-memory preview store.

## Checks and CI

- `pnpm run check` runs Prettier format checks, Biome linting and TypeScript type-checking across API, shared packages and web.
- `pnpm run build` type-checks the workspaces and builds the Vite client.
- `pnpm test` provisions isolated, migrated disposable PostgreSQL test databases (never touching the local `household` database) and exercises setup races, partial-state detection, optimistic revision conflicts, concurrent read synchronization, logins, rate limiting, tool discovery, preview/confirmation, replay and persistence over real Nest HTTP routes.
- `.github/workflows/ci.yml` runs frozen-lockfile install, format/lint/build checks, migration idempotency and the PostgreSQL integration suite on pull requests and pushes to `main`.
