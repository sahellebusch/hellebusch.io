import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { operations } from "@house/contract";
import { createApp } from "../src/app";
import { grokModelId, hasGrokKey, householdModel } from "../src/model";
import { Store } from "../src/store";
import { openTestStore } from "./helpers";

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

async function signedIn(
  t: { after: (fn: () => unknown) => void },
  model?: MockLanguageModelV4,
) {
  const store = await openTestStore();
  const sean = randomUUID();
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(randomUUID()),
  });
  const app = await createApp(store, model);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  t.after(() => store.onModuleDestroy());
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
  return {
    post,
    session: {
      cookie: login.cookie,
      "x-session-key": login.body.sessionKey,
    },
  };
}

test("household chat uses Grok grok-4.7 and the XAI_API_KEY secret", () => {
  const previous = process.env.XAI_API_KEY;
  try {
    delete process.env.XAI_API_KEY;
    assert.equal(hasGrokKey(), false);
    process.env.XAI_API_KEY = "  ";
    assert.equal(hasGrokKey(), false);
    process.env.XAI_API_KEY = "test-key";
    assert.equal(hasGrokKey(), true);
  } finally {
    if (previous === undefined) delete process.env.XAI_API_KEY;
    else process.env.XAI_API_KEY = previous;
  }
  const model = householdModel();
  assert.equal(grokModelId, "grok-4.7");
  assert.equal(model.modelId, grokModelId);
  assert.equal(model.provider.startsWith("xai"), true);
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

test("Grok chat reads settings and previews HH:mm cycle times", async (t) => {
  const model = new MockLanguageModelV4({
    doGenerate: [
      call("getSettings", {}),
      call("saveCycle", {
        name: "Morning",
        pattern: { days: ["Mon", "Wed", "Fri"] },
        times: ["08:00", "17:00"],
      }),
      call("saveCycle", { name: "Morning", times: ["8 am"] }),
    ],
  });
  const { post, session } = await signedIn(t, model);
  const settings = await post(
    "chat.send",
    { message: "Show my settings" },
    session,
  );
  assert.equal(settings.status, 200);
  assert.equal(settings.body.text, "Here are your current settings.");
  assert.ok(settings.body.settings);
  const preview = await post(
    "chat.send",
    { message: "Schedule Morning on Mon, Wed, Fri at 8 am and 5 pm" },
    session,
  );
  assert.equal(preview.status, 200);
  assert.equal(preview.body.text, "Review this change before I save it.");
  assert.ok(preview.body.preview);
  assert.deepEqual((await post("settings.get", {}, session)).body.cycles, []);
  const saved = await post(
    "chat.decide",
    { id: preview.body.preview.id, confirm: true },
    session,
  );
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.cycles[0].times, ["08:00", "17:00"]);
  const spoken = await post(
    "chat.send",
    { message: "Move Morning to 7:30 am" },
    session,
  );
  assert.equal(spoken.status, 200);
  assert.equal(spoken.body.preview, undefined);
  assert.deepEqual(
    (await post("settings.get", {}, session)).body.cycles[0].times,
    ["08:00", "17:00"],
  );
});

test("hosted chat previews writes and saves only after confirmation", async (t) => {
  const model = new MockLanguageModelV4({
    doGenerate: [
      call("updatePreferences", { clock: "24h" }),
      call("getSettings", {}),
    ],
  });
  const { post, session } = await signedIn(t, model);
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
  const { post, session } = await signedIn(t);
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
