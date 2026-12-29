import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { createUlid } from "@house/contract";
import { createApp } from "../src/app";
import { databaseUrl } from "../src/db/config";
import { runMigrations } from "../src/db/index";
import { CalendarDomainService } from "../src/domains/health/domain/services/calendar.service";
import { allowedOrigins } from "../src/domains/identity/application/services/household-access.guard";
import { PartialHouseholdStateError } from "../src/domains/identity/domain/errors/identity.error";
import { DrizzleSessionStoreAdapter } from "../src/domains/identity/infra/adapters/drizzle-session-store.adapter";
import { StaleSettingsRevisionError } from "../src/domains/settings/domain/errors/settings.error";
import { DrizzleDatabase } from "../src/modules/database/database.module";
import { TestDatabaseFixture, withTestStore } from "./helpers/fixtures";
import { withUnmigratedTestDb } from "./helpers/postgres";

const calendar = new CalendarDomainService();

function request(url: string) {
  return async (
    action: string,
    input: object = {},
    headers: Record<string, string> = {},
  ) => {
    const res = await fetch(`${url}/api/v1/${action}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:5173",
        ...headers,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json();
    return {
      body,
      status: res.status,
      headers: {
        cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
        "x-session-key": body.sessionKey ?? "",
      },
    };
  };
}

test("health reports 503 before migrations and 200 after idempotent migrations before setup", async (t) => {
  const { openPool } = await withUnmigratedTestDb(t);
  const pool = openPool();
  const store = new TestDatabaseFixture(pool);
  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const baseUrl = await app.getUrl();

  const before = await fetch(`${baseUrl}/health`);
  assert.equal(before.status, 503);

  await runMigrations(pool);
  await runMigrations(pool);

  const after = await fetch(`${baseUrl}/health`);
  assert.equal(after.status, 200);
  assert.deepEqual(await after.json(), { ok: true });
  assert.equal(await store.ready(), false);
});

test("competing concurrent setup requests allow one winner and never overwrite credentials", async (t) => {
  const prevToken = process.env.SETUP_TOKEN;
  process.env.SETUP_TOKEN = randomUUID();
  t.after(() => {
    if (prevToken === undefined) delete process.env.SETUP_TOKEN;
    else process.env.SETUP_TOKEN = prevToken;
  });

  const store = await withTestStore(t);
  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());

  const first = {
    setupToken: process.env.SETUP_TOKEN,
    sean: `sean-first-${randomUUID()}`,
    kelly: `kelly-first-${randomUUID()}`,
  };
  const second = {
    setupToken: process.env.SETUP_TOKEN,
    sean: `sean-second-${randomUUID()}`,
    kelly: `kelly-second-${randomUUID()}`,
  };

  const [resA, resB] = await Promise.all([
    post("identity.setup", first),
    post("identity.setup", second),
  ]);
  const statuses = [resA.status, resB.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 401]);

  const winner = resA.status === 200 ? first : second;
  const loser = resA.status === 200 ? second : first;
  assert.equal(
    (
      await post("identity.login", {
        username: "sean",
        password: winner.sean,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await post("identity.login", {
        username: "kelly",
        password: winner.kelly,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await post("identity.login", {
        username: "sean",
        password: loser.sean,
      })
    ).status,
    401,
  );
});

test("partial seat state is reported explicitly instead of overwriting or masking setup", async (t) => {
  const { openPool } = await withUnmigratedTestDb(t);
  const pool = openPool();
  await runMigrations(pool);
  await pool.query("INSERT INTO members (seat, password) VALUES ($1, $2)", [
    1,
    "existing-hash",
  ]);
  const store = new TestDatabaseFixture(pool);
  t.after(() => store.close());

  await assert.rejects(() => store.ready(), PartialHouseholdStateError);
  await assert.rejects(
    () => store.initialize({ sean: "new-sean", kelly: "new-kelly" }),
    PartialHouseholdStateError,
  );
  const { rows } = await pool.query(
    "SELECT seat, password FROM members ORDER BY seat",
  );
  assert.deepEqual(rows, [{ seat: 1, password: "existing-hash" }]);
});

test("optimistic revision locking rejects stale commits and concurrent relational occurrence syncs do not conflict", async (t) => {
  const store = await withTestStore(t);
  const sean = randomUUID();
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(randomUUID()),
  });

  const snapA = await store.read(1);
  const snapB = await store.read(1);
  snapA.data.preferences.clock = "24h";
  snapB.data.preferences.displayName = "Stale Update";

  const nextRev = await store.commit(1, snapA.revision, snapA.data);
  assert.equal(nextRev, 1);
  await assert.rejects(
    () => store.commit(1, snapB.revision, snapB.data),
    StaleSettingsRevisionError,
  );

  // Seed a cycle starting 3 days ago so sync() materializes occurrences across 4 days * 2 times = 8 slots.
  const start = calendar.addDays(calendar.localDate("America/Boise"), -3);
  const itemId = createUlid();
  await store.seedItem(1, {
    id: itemId,
    kind: "peptide",
    name: "Morning Blend",
    defaultAmount: 250,
    unit: "mcg",
    notes: "",
  });
  await store.seedCycle(
    1,
    {
      kind: "peptide",
      name: "Morning",
      times: ["08:00", "20:00"],
      pattern: "daily",
      start,
      end: null,
      window: null,
      item: "Morning Blend",
      dose: 250,
      unit: "mcg",
    },
    itemId,
  );

  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());
  const login = await post("identity.login", {
    username: "sean",
    password: sean,
  });
  assert.equal(login.status, 200);
  const auth = login.headers;

  const responses = await Promise.all([
    post("health.getToday", { kind: "peptide" }, auth),
    post("health.listHistory", { kind: "peptide" }, auth),
    post("health.listMyStreaks", {}, auth),
    post("health.listHouseholdStreaks", {}, auth),
  ]);
  for (const res of responses) {
    assert.equal(res.status, 200);
  }
  const occurrences = await store.listOccurrences(1, "peptide");
  const keys = occurrences.map((o) => `${o.cycleName}:${o.dueOn}:${o.time}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(occurrences.length, 8);
});

test("confirmed writes persist across store and server restarts, and hosted config fails closed", async (t) => {
  const { openPool } = await withUnmigratedTestDb(t);
  const pool1 = openPool();
  await runMigrations(pool1);

  const sean = `sean-${randomUUID()}-pw`;
  const kelly = `kelly-${randomUUID()}-pw`;
  const hasher = new PasswordHasher();

  const store1 = new TestDatabaseFixture(pool1);
  await store1.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
  });
  const app1 = await createApp(store1);
  await app1.listen(0, "127.0.0.1");
  const post1 = request(await app1.getUrl());

  const session1 = (
    await post1("identity.login", { username: "sean", password: sean })
  ).headers;
  const preview = await post1(
    "settings.updatePreferences",
    { clock: "24h", displayName: "Sean Persisted" },
    session1,
  );
  assert.equal(preview.status, 200);
  const decided = await post1(
    "chat.decide",
    { id: preview.body.id, confirm: true },
    session1,
  );
  assert.equal(decided.status, 200);
  await app1.close();

  // Reopen a brand-new pool, Store and Nest app against the same database.
  const store2 = new TestDatabaseFixture(openPool());
  const app2 = await createApp(store2);
  await app2.listen(0, "127.0.0.1");
  t.after(() => app2.close());
  const post2 = request(await app2.getUrl());

  const resumed = await post2("identity.me", {}, session1);
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.sessionKey, session1["x-session-key"]);
  const reloaded = await post2("settings.get", {}, session1);
  assert.equal(reloaded.status, 200);
  assert.equal(reloaded.body.preferences.clock, "24h");
  assert.equal(reloaded.body.preferences.displayName, "Sean Persisted");

  // Verify hosted runtime fails closed when APP_ORIGIN or DATABASE_URL is absent.
  const prevNodeEnv = process.env.NODE_ENV;
  const prevOrigin = process.env.APP_ORIGIN;
  const prevDbUrl = process.env.DATABASE_URL;
  try {
    process.env.NODE_ENV = "production";
    delete process.env.APP_ORIGIN;
    delete process.env.DATABASE_URL;
    assert.deepEqual(allowedOrigins(), []);
    assert.throws(() => databaseUrl(), /DATABASE_URL is required/);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = prevOrigin;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
  }
});

test("session store deletes by token and by expires where", async (t) => {
  const store = await withTestStore(t);
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash("sean-secret"),
    kelly: await hasher.hash("kelly-secret"),
  });
  const sessions = new DrizzleSessionStoreAdapter(
    new DrizzleDatabase(store.connection.db),
  );
  const now = Date.now();
  await sessions.save("live-token", {
    key: createUlid(),
    seat: 1,
    expires: now + 60_000,
  });
  await sessions.save("expired-token", {
    key: createUlid(),
    seat: 1,
    expires: now - 1,
  });

  await sessions.delete({ where: { token: "live-token" } });
  assert.equal(
    await sessions.findOne({ where: { token: "live-token" } }),
    null,
  );
  assert.ok(await sessions.findOne({ where: { token: "expired-token" } }));

  await sessions.save("live-token", {
    key: createUlid(),
    seat: 1,
    expires: now + 60_000,
  });
  await sessions.delete({ where: { expires: { lte: now } } });
  assert.equal(
    await sessions.findOne({ where: { token: "expired-token" } }),
    null,
  );
  assert.ok(await sessions.findOne({ where: { token: "live-token" } }));
});
