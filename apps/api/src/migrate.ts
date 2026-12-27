import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { databaseUrl, loadLocalEnv } from "./env";

const migrationsFolder = join(
  dirname(fileURLToPath(import.meta.url)),
  "../drizzle",
);

export async function migrateDatabase(url = databaseUrl()) {
  const pool = new pg.Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), { migrationsFolder });
  } finally {
    await pool.end();
  }
}

const entry =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (entry) {
  loadLocalEnv();
  await migrateDatabase();
  console.log("Migrations applied.");
}
