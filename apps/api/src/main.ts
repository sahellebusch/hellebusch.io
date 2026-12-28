import type { NestExpressApplication } from "@nestjs/platform-express";
import { createApp } from "./app";
import { databaseUrl, isHostedRuntime } from "./db/config";
import { createDatabase, createPool } from "./db/index";
import { allowedOrigins } from "./domains/identity/application/services/household-access.guard";
import { createHouseholdSetupService } from "./domains/identity/identity.module";
import { hasGrokKey } from "./domains/chat/infra/adapters/xai-chat-model.adapter";
import { CheckinSchedulerService } from "./domains/settings/application/services/checkin-scheduler.service";
import { hasVapidKeys } from "./domains/settings/infra/adapters/web-push-sender.adapter";

const hosted = isHostedRuntime();
const url = databaseUrl();
if (hosted && allowedOrigins().length === 0) {
  throw new Error("APP_ORIGIN is required in hosted mode.");
}

const connection = createDatabase(createPool(url));
try {
  await connection.checkDatabase();
} catch (error) {
  await connection.close();
  throw new Error(
    "Database is not ready. Run pnpm run db:up && pnpm run db:migrate first.",
    { cause: error },
  );
}

const setupService = createHouseholdSetupService(connection);
const ready = await setupService.isReady();
if (!hosted && !ready) {
  await connection.close();
  throw new Error("Run pnpm run setup to set both household passwords first.");
}
if (hosted && !ready && !process.env.SETUP_TOKEN?.trim()) {
  console.warn(
    "Household passwords are not configured yet; set SETUP_TOKEN to complete initial setup.",
  );
}

const app = (await createApp(connection)) as NestExpressApplication;
app.enableShutdownHooks();
app.set("trust proxy", 1);

const port = Number(process.env.PORT) || 3000;
const host = hosted
  ? process.env.HOST || "::"
  : process.env.HOST || "127.0.0.1";
await app.listen(port, host);
app.get(CheckinSchedulerService).start();
const grokStatus = hasGrokKey()
  ? "Grok chat: enabled"
  : "Grok chat: disabled (set XAI_API_KEY in apps/api/.env)";
const pushStatus = hasVapidKeys()
  ? "Push check-ins: enabled"
  : "Push check-ins: disabled (set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in apps/api/.env)";
console.log(
  hosted
    ? `Household API ready on ${host}:${port} (${grokStatus}; ${pushStatus})`
    : `Household API ready on ${process.env.PORTLESS_URL || `http://${host}:${port}`} (${grokStatus}; ${pushStatus})`,
);
