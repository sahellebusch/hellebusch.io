# Hellebusch household chat

A local settings workspace for two people. Chat can read or propose changes to named regimen schedules, repeating cycles, reminder rules, a display name, a clock format and a time zone. It does not recommend treatment, calculate doses, log intake or send notifications.

## Run locally

Use Node 22.24+ (including `node:sqlite`) and npm from the repository root. Run `npm ci`. For chat, install [Ollama](https://ollama.com/), start it with `OLLAMA_NO_CLOUD=1 ollama serve`, and run `ollama pull qwen3:4b-instruct` in another terminal (about 2.5 GB). Keep the local server running. You can override the default with `OLLAMA_MODEL` set to another locally installed tool-capable model. No paid API key is needed. Choose one login mode:

- **Google sign-in:** create a Google OAuth **Web application** client. Add `http://localhost:5173` as an authorized JavaScript origin and, if the consent screen is in testing, add only the two approved household accounts as test users. Run `GOOGLE_CLIENT_ID=<web-client-id> npm run dev` with your actual ID. The Google Identity Services button uses a popup and ID token, not an authorization-code exchange; no client secret or callback URL is needed. Open **http://localhost:5173** (not the numeric IP).
- **Synthetic demo:** with no Google client configured, run `npm run setup` once. Save the two generated test passwords locally; only scrypt hashes are stored. Run `npm run demo` and sign in with one of the synthetic accounts. Demo mode requires the explicit flag, is disabled in production, and has separate storage. `npm run dev` never falls back to demo access.

Both servers bind to loopback. Use localhost in a browser that supports Secure cookies on localhost. The Nest server runs on port 3000 behind Vite. The ignored `.household/` directory holds local SQLite data; keep it private. This is a local slice, not a production deployment. PostgreSQL, hosted TLS/origin configuration, persistent distributed sessions, an installable PWA and Web Push are out of scope.

## Try chat

Use one request per message. Select **Prompt ideas** to start with an editable example. When setting a calendar boundary, include the exact date as `YYYY-MM-DD`; the tool can only use dates included in the message. Confirm or cancel a preview before asking for another change.

- `Show my settings`
- `Schedule Morning on Mon, Wed, Fri at 8 am and 5 pm`
- `Set Morning to 5 days on, 2 days off`
- `Schedule Evening every 2 days at 18:00 starting 2027-01-01 until 2027-03-31`
- `Move Morning to 7:30 am` (replaces that schedule’s list of times)
- `Set Morning to continuous`, `Set Morning to no end date`, `End schedule Morning`
- `Turn on missed dose reminders`, `Turn off cycle ending reminders`, `Turn on all reminders`
- `Call me Avery`, `Set my time zone to America/Denver`, `Use a 24-hour clock`

These are examples, not a command syntax. A Vercel AI SDK `ToolLoopAgent` sends the current message and tool schemas to Ollama at `127.0.0.1:11434/v1`. The language model chooses tools and supplies arguments. The SDK can retry a malformed tool call once, then stops after a successful tool result or a service refusal. No previous chat, member identity, saved settings or successful tool results are fed back to the model. Use only a trusted local runtime without cloud forwarding. Do not enter account secrets in chat.

Review the proposed fields carefully: a model can misunderstand a request. The app displays server-crafted replies and validated results, never generated advice. If the model is unavailable there is no parser fallback; confirmed data is unaffected and the settings pages still work.

## Boundaries

- `packages/contract` defines strict Zod inputs/outputs and literal `POST /api/v1/domain.action` routes for oRPC. `apps/api` implements them with Nest `@Implement`. The client in `apps/web` uses an OpenAPI Link repository, TanStack Router and Query, view models, and shared shadcn components from `packages/ui`.
- The Nest guard checks browser origin and the member session. Only the login challenge and login are public. Google signatures, issuer, expiry, audience, a one-use browser-bound nonce and `email_verified` are checked server-side. Only the two approved address digests in `apps/api/src/google.ts` match. Digests avoid printing addresses in source; they are not secrets. Each seat is pinned to its first approved Google subject. There is no signup. SQLite also constrains the seat number.
- `@ChatTool` explicitly opts methods into the AI SDK tool set. The input and output schemas come from the corresponding contracts. Both transports call the same service with the authenticated session, never a member ID from text or a request body. Auth and confirmation are not tools.
- Writes stage a server-side proposal. Only `chat.decide` with its ID and a boolean can commit it. The proposal is session-bound, single-use, expires after five minutes, and becomes invalid on a newer proposal or settings revision. Sessions expire after 24 hours or API restart. Chat history stays in memory in the current page; reload clears it, but confirmed settings persist.

## Checks

`npm test` runs Node tests with synthetic users and in-memory SQLite. Only model inference is replaced by `MockLanguageModelV4` from `ai/test`; no model download is needed for tests. They exercise the Google gate, isolation, input validation, tool discovery, SDK correction loop, preview/confirmation, cancellation, stale writes, replay and logout over real Nest HTTP routes. `npm run build` type-checks the workspaces and builds the Vite client. `npm run lint` checks formatting.