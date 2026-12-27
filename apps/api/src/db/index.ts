import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { databaseUrl } from "./config";
import * as schema from "./schema";

export const migrationsFolder = fileURLToPath(
  new URL("../../drizzle", import.meta.url),
);

export function createPool(connectionString = databaseUrl()) {
  return new pg.Pool({
    connectionString,
    max: 10,
  });
}

export function createDb(pool: pg.Pool) {
  return drizzle(pool, { schema });
}

export async function runMigrations(pool: pg.Pool) {
  const db = createDb(pool);
  await migrate(db, { migrationsFolder });
}
