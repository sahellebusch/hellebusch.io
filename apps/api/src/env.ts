import { existsSync } from "node:fs";

export const localDatabaseUrl =
  "postgres://hellebusch:hellebusch@127.0.0.1:5432/hellebusch";

export function loadLocalEnv() {
  if (existsSync(".env")) process.loadEnvFile(".env");
}

export function databaseUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  const hosted = Boolean(
    process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID,
  );
  if (hosted) throw new Error("DATABASE_URL is required.");
  return localDatabaseUrl;
}
