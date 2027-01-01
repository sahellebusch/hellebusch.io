import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { DateTime } from "luxon";
import { createApp } from "../src/app";
import { withTestStore } from "./helpers/fixtures";

const zone = "America/Boise";

function localToday() {
  return DateTime.now().setZone(zone).toISODate()!;
}

function shiftDays(iso: string, days: number) {
  return DateTime.fromISO(iso, { zone }).plus({ days }).toISODate()!;
}

async function signIn(t: { after: (fn: () => unknown) => void }) {
  const store = await withTestStore(t);
  const sean = randomUUID();
  const kelly = randomUUID();
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
  });
  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const url = await app.getUrl();
  const post = async (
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
    return {
      status: res.status,
      body: await res.json(),
      cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
    };
  };
  const login = async (username: string, password: string) => {
    const result = await post("identity.login", { username, password });
    assert.equal(result.status, 200);
    return {
      cookie: result.cookie,
      "x-session-key": result.body.sessionKey as string,
    };
  };
  return {
    post,
    sean: await login("sean", sean),
    kelly: await login("kelly", kelly),
    store,
  };
}

async function saveChore(
  post: Awaited<ReturnType<typeof signIn>>["post"],
  headers: Record<string, string>,
  input: object,
) {
  const saved = await post("chores.save", input, headers);
  assert.equal(saved.status, 200);
  return saved;
}

test("chores save immediately and both seats share the board", async (t) => {
  const { post, sean, kelly, store } = await signIn(t);
  const today = localToday();
  const saved = await saveChore(post, sean, {
    name: "Water plants",
    interval: { count: 4, unit: "days" },
    firstDueOn: today,
  });
  assert.equal(saved.body.name, "Water plants");
  const seanBoard = await post("chores.getBoard", {}, sean);
  const kellyBoard = await post("chores.getBoard", {}, kelly);
  assert.equal(seanBoard.body.dueToday[0].name, "Water plants");
  assert.equal(kellyBoard.body.dueToday[0].name, "Water plants");
  assert.equal(seanBoard.body.dueToday[0].id, kellyBoard.body.dueToday[0].id);

  const seatColumn = await store.connection.pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'chores' AND column_name = 'seat'`,
  );
  assert.equal(seatColumn.rows.length, 0);
});

test("seat 2 can complete and assign a chore seat 1 created", async (t) => {
  const { post, sean, kelly } = await signIn(t);
  const today = localToday();
  await saveChore(post, sean, {
    name: "Take out trash",
    interval: { count: 1, unit: "weeks" },
    firstDueOn: today,
  });
  const board = await post("chores.getBoard", {}, kelly);
  const chore = board.body.dueToday[0];
  const assigned = await post(
    "chores.assign",
    { id: chore.id, ownerSeat: 2 },
    kelly,
  );
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.ownerSeat, 2);

  const completed = await post("chores.complete", { id: chore.id }, kelly);
  assert.equal(completed.status, 200);
  assert.equal(completed.body.dueToday.length, 0);
  const opened = await post("chores.get", { id: chore.id }, sean);
  assert.equal(opened.body.nextDueOn, shiftDays(today, 7));
  assert.equal(opened.body.lastCompletedByName.length > 0, true);
  assert.equal(opened.body.ownerSeat, 2);

  const undone = await post("chores.undoComplete", { id: chore.id }, sean);
  assert.equal(undone.status, 200);
  assert.equal(undone.body.dueToday[0].id, chore.id);
});

test("stale chore revision is rejected with 409", async (t) => {
  const { post, sean, kelly } = await signIn(t);
  const today = localToday();
  await saveChore(post, sean, {
    name: "Wipe counters",
    interval: { count: 1, unit: "days" },
    firstDueOn: today,
  });
  const chore = (await post("chores.getBoard", {}, sean)).body.dueToday[0];
  const first = await post(
    "chores.save",
    {
      id: chore.id,
      name: "Wipe counters tonight",
      interval: { count: 1, unit: "days" },
      firstDueOn: today,
      revision: chore.revision,
    },
    sean,
  );
  assert.equal(first.status, 200);
  const stale = await post(
    "chores.save",
    {
      id: chore.id,
      name: "Wipe counters now",
      interval: { count: 1, unit: "days" },
      firstDueOn: today,
      revision: chore.revision,
    },
    kelly,
  );
  assert.equal(stale.status, 409);
});

test("to-dos save immediately and either seat can complete them", async (t) => {
  const { post, sean, kelly } = await signIn(t);
  const saved = await post(
    "chores.saveTodo",
    { title: "Buy milk", category: "errand", dueOn: localToday() },
    sean,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.body.title, "Buy milk");
  assert.equal(saved.body.category, "errand");
  assert.equal(saved.body.dueOn, localToday());
  const listed = await post("chores.listTodos", {}, kelly);
  assert.equal(listed.body.open[0].title, "Buy milk");
  const completed = await post(
    "chores.completeTodo",
    { id: listed.body.open[0].id },
    kelly,
  );
  assert.equal(completed.status, 200);
  assert.equal(completed.body.open.length, 0);
  assert.equal(completed.body.completedToday[0].title, "Buy milk");
});
