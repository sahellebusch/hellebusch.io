import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const apiEnv = fileURLToPath(new URL("../../.env", import.meta.url));
let envLoaded = false;

export function loadApiEnv() {
  if (envLoaded) return;
  envLoaded = true;
  if (existsSync(apiEnv)) process.loadEnvFile(apiEnv);
}

export function isHostedRuntime() {
  return Boolean(
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_PROJECT_ID ||
    process.env.NODE_ENV === "production",
  );
}

export function databaseUrl() {
  loadApiEnv();
  const explicit = process.env.DATABASE_URL?.trim();
  if (explicit) return explicit;
  if (isHostedRuntime()) {
    throw new Error("DATABASE_URL is required in hosted mode.");
  }
  return "postgresql://household:household@127.0.0.1:5432/household";
}
