import type { NestExpressApplication } from "@nestjs/platform-express";
import { allowedOrigins } from "./access";
import { createApp } from "./app";
import { databaseUrl, isHostedRuntime } from "./db/config";
import { createPool } from "./db/index";
import { hasGrokKey } from "./model";
import { createStore } from "./store";

const hosted = isHostedRuntime();
const url = databaseUrl();
if (hosted && allowedOrigins().length === 0) {
  throw new Error("APP_ORIGIN is required in hosted mode.");
}

const store = createStore(createPool(url));
try {
  await store.checkDatabase();
} catch (error) {
  await store.close();
  throw new Error(
    "Database is not ready. Run pnpm run db:up && pnpm run db:migrate first.",
    { cause: error },
  );
}

const ready = await store.ready();
if (!hosted && !ready) {
  await store.close();
  throw new Error("Run pnpm run setup to set both household passwords first.");
}
if (hosted && !ready && !process.env.SETUP_TOKEN?.trim()) {
  console.warn(
    "Household passwords are not configured yet; set SETUP_TOKEN to complete initial setup.",
  );
}

const app = (await createApp(store)) as NestExpressApplication;
app.enableShutdownHooks();
app.set("trust proxy", 1);

const port = Number(process.env.PORT) || 3000;
const host = hosted
  ? process.env.HOST || "::"
  : process.env.HOST || "127.0.0.1";
await app.listen(port, host);
const grokStatus = hasGrokKey()
  ? "Grok chat: enabled"
  : "Grok chat: disabled (set XAI_API_KEY in apps/api/.env)";
console.log(
  hosted
    ? `Household API ready on ${host}:${port} (${grokStatus})`
    : `Household API ready on ${process.env.PORTLESS_URL || `http://${host}:${port}`} (${grokStatus})`,
);
