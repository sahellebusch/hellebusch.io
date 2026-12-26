import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { createApp } from "../src/app";
import { initialSettings, Store } from "../src/store";
import { approvedSeat, GoogleIdentity } from "../src/google";
import { ChatService } from "../src/chat";
import { SettingsService } from "../src/settings";
import { operations } from "@house/contract";

// Do not contact an inference server even when a local developer enabled one.
delete process.env.OLLAMA_MODEL;

test("Google gate rejects unknown accounts, enforces two subjects, and disables password fallback", async (t) => {
  const store = new Store(":memory:");
  assert.equal(approvedSeat("other@example.invalid", true), undefined);
  store.bindSubject(1, "first");
  store.bindSubject(1, "first");
  store.bindSubject(2, "second");
  assert.throws(() => store.bindSubject(1, "changed"));
  assert.throws(() => store.bindSubject(3, "third"));
  const app = await createApp(store, new GoogleIdentity("synthetic-client"));
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());
  const challenge = await post("identity.challenge");
  assert.equal(challenge.body.demo, false);
  assert.equal(
    (
      await post(
        "identity.login",
        { email: "one@example.invalid", password: "wrong" },
        challenge.headers,
      )
    ).status,
    401,
  );
});

test("only decorated operations become SDK tools; invalid and stale proposals cannot write", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.onModuleDestroy());
  store.initialize([account("one"), account("two")]);
  const service = new SettingsService(store);
  const chat = new ChatService(service);
  const session = { seat: 1, key: randomUUID(), expires: Infinity };
  const otherTab = { ...session, key: randomUUID() };
  assert.deepEqual(
    Object.keys(chat.tools(session)).sort(),
    Object.keys(operations).sort(),
  );
  assert.equal(
    (await chat.send(session, "What dose should I take?")).preview,
    undefined,
  );
  assert.equal(
    (await chat.send(session, "Change my password")).preview,
    undefined,
  );
  assert.equal(
    (await chat.send(session, "Set my time zone to Nowhere")).preview,
    undefined,
  );
  const first = await chat.send(session, "Use a 24-hour clock");
  assert.ok(first.preview);
  assert.throws(() => service.decide(otherTab, first.preview!.id, true));
  const second = await chat.send(otherTab, "Turn on missed dose reminders");
  assert.ok(second.preview);
  service.decide(session, first.preview.id, true);
  assert.throws(() => service.decide(otherTab, second.preview!.id, true));
  assert.equal(service.getSettings(session).reminders.doseMissed, false);
});

function account(name: string, hash = "disabled") {
  return {
    email: `${name}@example.invalid`,
    hash,
    data: initialSettings(name),
  };
}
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

test("dotted Nest endpoints and offline AI SDK round trip, with scoped one-use confirmation", async (t) => {
  const store = new Store(":memory:");
  const password = randomUUID();
  const hash = await new PasswordHasher().hash(password);
  store.initialize([account("one", hash), account("two", hash)]);
  const app = await createApp(store, null);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());
  assert.equal((await post("settings.get")).status, 401);
  const first = await post("identity.login", {
    email: "one@example.invalid",
    password,
  });
  const second = await post("identity.login", {
    email: "two@example.invalid",
    password,
  });
  const a = first.headers,
    b = second.headers;
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal((await post("settings/get", {}, a)).status, 404);
  assert.equal(
    (await post("settings.get", {}, { ...a, origin: "https://other.invalid" }))
      .status,
    403,
  );
  assert.equal(
    (await post("settings.get", {}, { ...a, cookie: b.cookie })).status,
    401,
  );
  assert.equal(
    (
      await post(
        "settings.updatePreferences",
        { displayName: "Test", seat: 2 },
        a,
      )
    ).status,
    400,
  );
  assert.equal(
    (await post("regimen.saveCycle", { name: "Morning", times: ["25:00"] }, a))
      .status,
    400,
  );
  const turn = await post(
    "chat.send",
    {
      message:
        "Schedule Morning on Mon, Wed, Fri at 8 am and 5 pm 5 days on, 2 days off",
    },
    a,
  );
  assert.equal(turn.status, 200);
  const decision = { id: turn.body.preview.id, confirm: true };
  assert.deepEqual((await post("settings.get", {}, a)).body.cycles, []);
  assert.equal((await post("chat.decide", decision, b)).status, 409);
  assert.equal(
    (await post("chat.decide", { ...decision, times: ["10:00"] }, a)).status,
    400,
  );
  assert.equal((await post("chat.decide", decision, a)).status, 200);
  assert.equal((await post("chat.decide", decision, a)).status, 409);
  const result = await post("chat.send", { message: "Show my settings" }, a);
  const cycle = result.body.settings.cycles[0];
  assert.deepEqual(cycle.times, ["08:00", "17:00"]);
  assert.deepEqual(cycle.window, { on: 5, off: 2 });
  assert.deepEqual(cycle.pattern.days, ["Mon", "Wed", "Fri"]);
  assert.deepEqual((await post("settings.get", {}, b)).body.cycles, []);
  const end = await post("regimen.endCycle", { name: "Morning" }, a);
  await post("chat.decide", { id: end.body.id, confirm: false }, a);
  assert.equal((await post("settings.get", {}, a)).body.cycles.length, 1);
  await post("identity.logout", {}, a);
  assert.equal((await post("settings.get", {}, a)).status, 401);
});
