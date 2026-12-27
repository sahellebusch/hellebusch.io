import pg from "pg";
import { migrateDatabase } from "../src/migrate";
import { Store } from "../src/store";

const adminUrl =
  process.env.DATABASE_URL?.replace(/\/[^/]+$/, "/postgres") ||
  "postgres://hellebusch:hellebusch@127.0.0.1:5432/postgres";
const testUrl =
  process.env.DATABASE_URL_TEST ||
  "postgres://hellebusch:hellebusch@127.0.0.1:5432/hellebusch_test";

async function ensureTestDatabase() {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    const found = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = 'hellebusch_test'",
    );
    if (!found.rowCount) await client.query("CREATE DATABASE hellebusch_test");
  } finally {
    await client.end();
  }
}

export async function openTestStore() {
  await ensureTestDatabase();
  await migrateDatabase(testUrl);
  const store = await Store.connect(testUrl);
  await store.reset();
  return store;
}
