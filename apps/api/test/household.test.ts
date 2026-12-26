import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { createApp } from "../src/app";
import { initialSettings, Store } from "../src/store";
import { approvedSeat, GoogleIdentity } from "../src/google";
import { ChatService } from "../src/chat";
import { SettingsService } from "../src/settings";
import { operations } from "@house/contract";

// Only inference is mocked. Tool discovery, SDK routing, validation, execution
// and the confirmation boundary all run as in the application.
function call(toolName: string, args: object): LanguageModelV4GenerateResult {
  return {
    content: [
      {
        type: "tool-call",
        toolCallId: randomUUID(),
        toolName,
        input: JSON.stringify(args),
      },
    ],
    finishReason: { unified: "tool-calls", raw: undefined },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
    warnings: [],
  };
}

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
  const model = new MockLanguageModelV4({
    doGenerate: [
      call("updatePreferences", { timeZone: "Nowhere" }),
      call("updatePreferences", { timeZone: "Nowhere" }),
      call("updatePreferences", { clock: "24h" }),
      call("updateReminders", { doseMissed: true }),
    ],
  });
  const chat = new ChatService(service, model);
  const session = { seat: 1, key: randomUUID(), expires: Infinity };
  const otherTab = { ...session, key: randomUUID() };
  assert.deepEqual(
    Object.keys(chat.tools(session, "")).sort(),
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
  assert.equal(model.doGenerateCalls.length, 2);
  assert.equal(model.doGenerateCalls[1].prompt.at(-1)?.role, "tool");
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

test("no grammar fallback or model-selected seat, even on a familiar prompt", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.onModuleDestroy());
  store.initialize([account("one"), account("two")]);
  const service = new SettingsService(store);
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error("Model offline");
    },
  });
  const session = { seat: 1, key: randomUUID(), expires: Infinity };
  const prompt = "Use a 24-hour clock";
  const reply = await new ChatService(service, model).send(session, prompt);
  assert.match(reply.text, /unavailable/);
  assert.equal(reply.preview, undefined);
  assert.equal(model.doGenerateCalls.length, 1);
  const invalid = new MockLanguageModelV4({
    doGenerate: call("updatePreferences", { clock: "24h", seat: 2 }),
  });
  const refused = await new ChatService(service, invalid).send(session, prompt);
  assert.equal(refused.preview, undefined);
  const dated = new MockLanguageModelV4({
    doGenerate: call("saveCycle", {
      name: "Evening",
      times: ["18:00"],
      start: "2027-01-02",
    }),
  });
  const chat = new ChatService(service, dated);
  const request = "Schedule Evening at 6 pm";
  assert.equal((await chat.send(session, request)).preview, undefined);
  assert.ok(
    (await chat.send(session, `${request} starting 2027-01-02`)).preview,
  );
  const multiple = new MockLanguageModelV4({
    doGenerate: {
      ...call("getSettings", {}),
      content: [
        ...call("updatePreferences", { clock: "24h" }).content,
        ...call("updateReminders", { doseDue: false }).content,
      ],
    },
  });
  const previous = { ...session };
  const ambiguous = await new ChatService(service, multiple).send(
    session,
    prompt,
  );
  assert.equal(ambiguous.preview, undefined);
  assert.deepEqual(session, previous);
  assert.equal(store.read(1).revision, 0);
  assert.equal(store.read(2).revision, 0);
});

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
  const model = new MockLanguageModelV4({
    doGenerate: [
      call("saveCycle", {
        name: "Morning",
        times: ["08:00", "17:00"],
        pattern: { days: ["Mon", "Wed", "Fri"] },
        window: { on: 5, off: 2 },
      }),
      call("getSettings", {}),
    ],
  });
  const app = await createApp(store, null, model);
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
  assert.deepEqual(
    model.doGenerateCalls[0].tools?.map((tool) => tool.name).sort(),
    Object.keys(operations).sort(),
  );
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
  assert.equal(model.doGenerateCalls.length, 2);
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
