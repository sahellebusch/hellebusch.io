import pg from "pg";
import { databaseUrl } from "../../src/db/config";
import {
  createDatabase,
  createPool,
  type DatabaseConnection,
  runMigrations,
} from "../../src/db/index";
import { createUlid } from "../../src/shared/ddd/ulid";

export interface TestContext {
  after: (fn: () => unknown) => void;
}

function adminConnectionUrl(baseUrl: string) {
  const url = new URL(baseUrl);
  url.pathname = "/postgres";
  return url.toString();
}

function databaseConnectionUrl(baseUrl: string, dbName: string) {
  const url = new URL(baseUrl);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export async function withUnmigratedTestDb(t: TestContext) {
  const baseUrl = databaseUrl();
  const dbName = `household_test_${createUlid().toLowerCase()}`;
  const admin = new pg.Client({
    connectionString: adminConnectionUrl(baseUrl),
  });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end();
  }

  const url = databaseConnectionUrl(baseUrl, dbName);
  const pools: pg.Pool[] = [];
  const openPool = () => {
    const pool = createPool(url);
    pools.push(pool);
    return pool;
  };

  const cleanups: Array<() => unknown> = [];
  const originalAfter = t.after.bind(t);
  t.after = (fn: () => unknown) => {
    cleanups.push(fn);
  };

  originalAfter(async () => {
    for (const fn of cleanups.reverse()) {
      await fn();
    }
    await Promise.allSettled(
      pools.map((p) => (p.ended ? Promise.resolve() : p.end())),
    );
    const cleanup = new pg.Client({
      connectionString: adminConnectionUrl(baseUrl),
    });
    await cleanup.connect();
    try {
      await cleanup.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    } finally {
      await cleanup.end();
    }
  });

  return { dbName, url, openPool };
}

export async function withTestDatabase(
  t: TestContext,
): Promise<DatabaseConnection> {
  const { openPool } = await withUnmigratedTestDb(t);
  const pool = openPool();
  await runMigrations(pool);
  const connection = createDatabase(pool);
  t.after(() => connection.close());
  return connection;
}
