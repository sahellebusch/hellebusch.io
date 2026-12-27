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

export type DrizzleClient = ReturnType<typeof createDb>;

export class DatabaseConnection {
  readonly db: DrizzleClient;
  private closing?: Promise<void>;

  constructor(readonly pool: pg.Pool = createPool()) {
    this.db = createDb(pool);
  }

  async checkDatabase(): Promise<void> {
    await this.db
      .select({ seat: schema.members.seat })
      .from(schema.members)
      .limit(1);
  }

  close(): Promise<void> {
    if (!this.closing) {
      this.closing = this.pool.ended ? Promise.resolve() : this.pool.end();
    }
    return this.closing;
  }
}

export function createDatabase(pool: pg.Pool = createPool()) {
  return new DatabaseConnection(pool);
}

export async function runMigrations(pool: pg.Pool) {
  const db = createDb(pool);
  await migrate(db, { migrationsFolder });
}
