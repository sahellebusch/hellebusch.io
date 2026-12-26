# Hellebusch household chat

A private household app for two people. Signed-in members can track peptide items, dilution arithmetic, mixes, dose logs, history, on/off cycles, and a shared `regimen.peptide` streak. Chat can read or propose changes to named schedules, peptide items, mixes, reminder rules, a display name, a clock format and a time zone. It does not recommend treatment or send notifications.

## Run locally

Use Node 22.24+ (including `node:sqlite`) and npm from the repository root. Run `npm ci`. Chat works without Ollama: the API uses an in-process Vercel AI SDK model that maps household requests onto the same confirmed settings tools. To use a remote OpenAI-compatible model instead, set `CHAT_BASE_URL` and `CHAT_MODEL`, plus `CHAT_API_KEY` when the host requires it. `OLLAMA_BASE_URL` and `OLLAMA_MODEL` still select a reachable Ollama-compatible server.

1. Run `npm run setup` once in a private terminal. Enter and confirm **different** passwords of 15–256 characters for Sean Hellebusch (`sean`) and Kelly Hellebusch (`kelly`). Input is hidden. Use a password manager; there are no default passwords, recovery links or public registration.
2. Run `npm run dev` and open **http://localhost:5173** (not the numeric IP). Sign in with your username and password.

Setup stores only salted scrypt hashes in `.household/settings.sqlite`. It preserves existing settings for the same two seats, creates any missing seat and refuses to overwrite existing passwords. The old demo database is not used. Changing a display name in chat does not change a username.

Both servers bind to loopback. Use localhost in a browser that supports Secure cookies on localhost. The Nest server runs on port 3000 behind Vite. The ignored `.household/` directory holds local SQLite data; keep it private.

## Hosted setup

On Railway the same app serves the website and API. Set `APP_ORIGIN` to the public HTTPS origin, mount a volume for SQLite, and set `SETUP_TOKEN`. Open the site once, enter that token, and choose the two household passwords. Do not put passwords or the setup token in the repository. Chat does not need Ollama on Railway or on a member’s machine. Peptide screens work independently of chat. Sessions stay in memory and reset on restart. PostgreSQL, an installable PWA and Web Push remain out of scope for this slice. Cycle-off reminders appear on Today; push delivery can wait.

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

These are examples, not a command syntax. A Vercel AI SDK `ToolLoopAgent` sends the current message and tool schemas to the household chat model. By default that model runs in the API process and chooses one settings tool from the request. A remote model is used only when `CHAT_BASE_URL` or `OLLAMA_BASE_URL` is set. The SDK can retry a malformed tool call once, then stops after a successful tool result or a service refusal. No previous chat, member identity, saved settings or successful tool results are fed back to the model. Do not enter account secrets in chat.

Review the proposed fields carefully: a request can be misunderstood. The app displays server-crafted replies and validated results, never generated advice. Writes still wait for confirmation. If a configured remote model is unavailable, confirmed data is unaffected and the settings pages still work.

## Boundaries

- `packages/contract` defines strict Zod inputs/outputs and literal `POST /api/v1/domain.action` routes for oRPC. `apps/api` implements them with Nest `@Implement`. The client in `apps/web` uses an OpenAPI Link repository, TanStack Router and Query, view models, and shared shadcn components from `packages/ui`.
- The Nest guard checks browser origin and the member session. Only `identity.login` is public. The server maps the two fixed usernames to seats, SQLite constrains seat numbers, and the API limits sign-in attempts to five per minute across the household. There is no signup, third account, or alternate login provider.
- `@ChatTool` explicitly opts methods into the AI SDK tool set. The input and output schemas come from the corresponding contracts. Both transports call the same service with the authenticated session, never a member ID from text or a request body. Auth and confirmation are not tools.
- Writes stage a server-side proposal. Only `chat.decide` with its ID and a boolean can commit it. The proposal is session-bound, single-use, expires after five minutes, and becomes invalid on a newer proposal or settings revision. Sessions expire after 24 hours or API restart. Chat history stays in memory in the current page; reload clears it, but confirmed settings persist.

## Checks

`npm test` uses generated test passwords and in-memory SQLite. Mocked-model tests replace inference with `MockLanguageModelV4` from `ai/test`. The hosted chat test uses the default in-process model and needs no model download. Tests cover both logins, third-account rejection, rate limiting, isolation, input validation, tool discovery, SDK correction, preview/confirmation, cancellation, stale writes, replay and logout over real Nest HTTP routes. `npm run build` type-checks the workspaces and builds the Vite client. `npm run lint` checks formatting.
