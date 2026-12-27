import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { operations } from "@house/contract";
import { createApp } from "../src/app";
import { interpretChat } from "../src/model";
import { Store } from "../src/store";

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

test("household chat phrases map to one settings tool", () => {
  assert.deepEqual(interpretChat("Show my settings"), {
    toolName: "getSettings",
    input: {},
  });
  assert.deepEqual(interpretChat("Use a 24-hour clock"), {
    toolName: "updatePreferences",
    input: { clock: "24h" },
  });
  assert.deepEqual(interpretChat("Set my time zone to America/Denver"), {
    toolName: "updatePreferences",
    input: { timeZone: "America/Denver" },
  });
  assert.deepEqual(interpretChat("Turn off cycle ending reminders"), {
    toolName: "updateReminders",
    input: { cycleEnding: false },
  });
  assert.deepEqual(interpretChat("Save peptide Morning Blend 500 mcg"), {
    toolName: "saveItem",
    input: { name: "Morning Blend", defaultAmount: 500, unit: "mcg" },
  });
  assert.deepEqual(interpretChat("Save mix for Morning Blend 10 mg in 2 ml"), {
    toolName: "saveMix",
    input: { item: "Morning Blend", vialMg: 10, diluentMl: 2 },
  });
  assert.deepEqual(
    interpretChat("Schedule Morning on Mon, Wed, Fri at 8 am and 5 pm"),
    {
      toolName: "saveCycle",
      input: {
        name: "Morning",
        pattern: { days: ["Mon", "Wed", "Fri"] },
      },
    },
  );
  assert.equal(interpretChat("Move Morning to 7:30 am"), undefined);
  assert.deepEqual(interpretChat("Set Morning to 5 days on, 2 days off"), {
    toolName: "saveCycle",
    input: { name: "Morning", window: { on: 5, off: 2 } },
  });
  assert.deepEqual(interpretChat("End schedule Morning"), {
    toolName: "endCycle",
    input: { name: "Morning" },
  });
  assert.equal(interpretChat("What dose should I take?"), undefined);
});

test("saveCycle accepts local HH:mm and rejects spoken clock times", () => {
  const schema = operations.saveCycle["~orpc"].inputSchema!;
  assert.deepEqual(
    schema.parse({ name: "Morning", times: ["08:00", "17:00"] }),
    {
      name: "Morning",
      times: ["08:00", "17:00"],
    },
  );
  assert.throws(() => schema.parse({ name: "Morning", times: ["8 am"] }));
  assert.throws(() => schema.parse({ name: "Morning", times: ["7:30 am"] }));
});

test("hosted chat previews writes and saves only after confirmation", async (t) => {
  const store = new Store(":memory:");
  const sean = randomUUID();
  const hasher = new PasswordHasher();
  store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(randomUUID()),
  });
  const model = new MockLanguageModelV4({
    doGenerate: [
      call("updatePreferences", { clock: "24h" }),
      call("getSettings", {}),
    ],
  });
  const app = await createApp(store, model);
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
  const login = await post("identity.login", {
    username: "sean",
    password: sean,
  });
  assert.equal(login.status, 200);
  const session = {
    cookie: login.cookie,
    "x-session-key": login.body.sessionKey,
  };
  const preview = await post(
    "chat.send",
    { message: "Use a 24-hour clock" },
    session,
  );
  assert.equal(preview.status, 200);
  assert.equal(preview.body.text, "Review this change before I save it.");
  assert.ok(preview.body.preview);
  assert.equal(
    (await post("settings.get", {}, session)).body.preferences.clock,
    "12h",
  );
  const saved = await post(
    "chat.decide",
    { id: preview.body.preview.id, confirm: true },
    session,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.body.preferences.clock, "24h");
  const settings = await post(
    "chat.send",
    { message: "Show my settings" },
    session,
  );
  assert.equal(settings.body.settings.preferences.clock, "24h");
  const refused = await post(
    "chat.send",
    { message: "What dose should I take?" },
    session,
  );
  assert.match(refused.body.text, /can’t recommend/);
  assert.equal(refused.body.preview, undefined);
});

test("missing Grok key returns a clear chat error and saves nothing", async (t) => {
  const previous = process.env.XAI_API_KEY;
  delete process.env.XAI_API_KEY;
  t.after(() => {
    if (previous === undefined) delete process.env.XAI_API_KEY;
    else process.env.XAI_API_KEY = previous;
  });
  const store = new Store(":memory:");
  const sean = randomUUID();
  const hasher = new PasswordHasher();
  store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(randomUUID()),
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
  const login = await post("identity.login", {
    username: "sean",
    password: sean,
  });
  const session = {
    cookie: login.cookie,
    "x-session-key": login.body.sessionKey,
  };
  const reply = await post(
    "chat.send",
    { message: "Use a 24-hour clock" },
    session,
  );
  assert.equal(reply.status, 200);
  assert.equal(
    reply.body.text,
    "Chat needs the XAI_API_KEY secret. Nothing was saved.",
  );
  assert.equal(reply.body.preview, undefined);
  assert.equal(
    (await post("settings.get", {}, session)).body.preferences.clock,
    "12h",
  );
});
