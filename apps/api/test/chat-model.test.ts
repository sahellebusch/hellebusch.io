import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import type { MockLanguageModelV4 } from "ai/test";
import { mockChatModel } from "./helpers/chat-model";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { asSchema } from "ai";
import { createUlid, operations } from "@house/contract";
import { createApp } from "../src/app";
import { HouseholdChatService } from "../src/domains/chat/application/services/household-chat.service";
import {
  grokModelId,
  hasGrokKey,
  householdModel,
  webSearchToolName,
  XaiChatModelAdapter,
} from "../src/domains/chat/infra/adapters/xai-chat-model.adapter";
import { withTestStore } from "./helpers/fixtures";
import type { TestContext } from "./helpers/postgres";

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

function say(text: string): LanguageModelV4GenerateResult {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: "stop", raw: undefined },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
    warnings: [],
  };
}

async function signedIn(t: TestContext, model?: MockLanguageModelV4) {
  const store = await withTestStore(t);
  const sean = randomUUID();
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(randomUUID()),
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
  return {
    url,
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
  const adapter = new XaiChatModelAdapter(model);
  assert.deepEqual(Object.keys(adapter.searchTools()), [webSearchToolName]);
});

test("Grok tool schemas omit Unicode property escapes from name fields", async (t) => {
  const store = await withTestStore(t);
  await store.initialize({ sean: "disabled", kelly: "disabled" });
  const app = await createApp(store, mockChatModel({ doGenerate: [] }));
  await app.init();
  t.after(() => app.close());
  const chat = app.get(HouseholdChatService);
  const tools = chat.tools(
    { seat: 1, key: createUlid(), expires: Infinity },
    "Call me Avery",
  );
  for (const name of Object.keys(operations)) {
    const schema = await asSchema(tools[name].inputSchema).jsonSchema;
    assert.doesNotMatch(JSON.stringify(schema), /\\[pP]\{/);
  }
  const preferences = await asSchema(tools.updatePreferences.inputSchema)
    .jsonSchema;
  assert.equal(
    (preferences as { properties?: { displayName?: { maxLength?: number } } })
      .properties?.displayName?.maxLength,
    48,
  );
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
  const model = mockChatModel({
    doGenerate: [
      call("getSettings", {}),
      say(""),
      call("saveCycle", {
        name: "Morning",
        pattern: { days: ["Mon", "Wed", "Fri"] },
        times: ["08:00", "17:00"],
      }),
      say(""),
      call("saveCycle", { name: "Morning", times: ["8 am"] }),
      say(""),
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
  assert.match(preview.body.text, /check the change below/i);
  assert.ok(preview.body.preview);
  assert.deepEqual(
    (await post("health.listCycles", { kind: "peptide" }, session)).body.items,
    [],
  );
  const saved = await post(
    "chat.decide",
    { id: preview.body.preview.id, confirm: true },
    session,
  );
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body, { committed: true });
  const cyclesAfter = (
    await post("health.listCycles", { kind: "peptide" }, session)
  ).body.items;
  assert.deepEqual(cyclesAfter[0].times, ["08:00", "17:00"]);
  const spoken = await post(
    "chat.send",
    { message: "Move Morning to 7:30 am" },
    session,
  );
  assert.equal(spoken.status, 200);
  assert.equal(spoken.body.preview, undefined);
  assert.deepEqual(
    (await post("health.listCycles", { kind: "peptide" }, session)).body
      .items[0].times,
    ["08:00", "17:00"],
  );
});

test("hosted chat previews writes and saves only after confirmation", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("updatePreferences", { clock: "24h" }),
      say(""),
      call("getSettings", {}),
      say(""),
    ],
  });
  const { post, session } = await signedIn(t, model);
  const preview = await post(
    "chat.send",
    { message: "Use a 24-hour clock" },
    session,
  );
  assert.equal(preview.status, 200);
  assert.match(preview.body.text, /check the change below/i);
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
  assert.deepEqual(saved.body, { committed: true });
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

test("Grok chat can search the web and cite sources without writing", async (t) => {
  const previous = process.env.XAI_API_KEY;
  process.env.XAI_API_KEY = "test-key";
  t.after(() => {
    if (previous === undefined) delete process.env.XAI_API_KEY;
    else process.env.XAI_API_KEY = previous;
  });
  const sourceUrl = "https://example.com/weather";
  const model = mockChatModel({
    provider: "xai.responses",
    doGenerate: [
      {
        content: [
          {
            type: "source",
            sourceType: "url",
            id: "weather-1",
            url: sourceUrl,
            title: "Weather",
          },
          {
            type: "text",
            text: "It is sunny and 72°F in Boise today.",
          },
        ],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 0, text: 0, reasoning: 0 },
        },
        warnings: [],
      },
    ],
  });
  const { post, session } = await signedIn(t, model);
  const reply = await post(
    "chat.send",
    { message: "What's the weather in Boise today?" },
    session,
  );
  assert.equal(reply.status, 200);
  assert.match(reply.body.text, /sunny and 72/);
  assert.deepEqual(reply.body.sources, [
    { url: "https://example.com/weather", title: "Weather" },
  ]);
  assert.equal(reply.body.preview, undefined);
  assert.equal(reply.body.settings, undefined);
  assert.equal(
    (await post("settings.get", {}, session)).body.preferences.clock,
    "12h",
  );
  assert.deepEqual(
    model.doStreamCalls[0]?.tools?.map((tool) => tool.name).sort(),
    [
      ...Object.keys(operations),
      "saveChore",
      "archiveChore",
      "saveTodo",
      "archiveTodo",
      "completeChore",
      "undoCompleteChore",
      "completeTodo",
      "undoTodo",
      "assignChore",
      "assignTodo",
      webSearchToolName,
    ].sort(),
  );
  const instructions = JSON.stringify(model.doStreamCalls[0]?.prompt);
  assert.match(instructions, /web_search/);
});

test("chat stream reports thinking and tool steps before the reply", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      {
        content: [
          {
            type: "reasoning",
            text: "I should read the saved preferences first.",
          },
          {
            type: "tool-call",
            toolCallId: randomUUID(),
            toolName: "getSettings",
            input: JSON.stringify({}),
          },
        ],
        finishReason: { unified: "tool-calls", raw: undefined },
        usage: {
          inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 0, text: 0, reasoning: 0 },
        },
        warnings: [],
      },
      say("You are using a 12-hour clock."),
    ],
  });
  const { url, session } = await signedIn(t, model);
  const response = await fetch(`${url}/api/v1/chat.stream`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:5173",
      cookie: session.cookie,
      "x-session-key": session["x-session-key"],
    },
    body: JSON.stringify({ message: "Show my settings" }),
  });
  assert.equal(response.status, 200);
  const payload = await response.text();
  assert.match(payload, /I should read the saved preferences first/);
  assert.match(payload, /Reading your settings/);
  assert.match(payload, /You are using a 12-hour clock/);
  assert.match(payload, /"type":"reply"/);
});

test("ordinary chat replies without writing settings", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      say("A prime number is divisible only by 1 and itself."),
      say("You asked what a prime number is."),
    ],
  });
  const { post, session } = await signedIn(t, model);
  const first = await post(
    "chat.send",
    { message: "What is a prime number?" },
    session,
  );
  assert.equal(first.status, 200);
  assert.equal(
    first.body.text,
    "A prime number is divisible only by 1 and itself.",
  );
  assert.equal(first.body.preview, undefined);
  assert.equal(first.body.settings, undefined);
  const follow = await post(
    "chat.send",
    {
      message: "What did I just ask?",
      conversationId: first.body.conversationId,
    },
    session,
  );
  assert.equal(follow.body.text, "You asked what a prime number is.");
  assert.equal(model.doStreamCalls.length, 2);
  assert.equal(
    (await post("settings.get", {}, session)).body.preferences.clock,
    "12h",
  );
  const prompt = JSON.stringify(model.doStreamCalls[1]?.prompt);
  assert.match(prompt, /What is a prime number\?/);
  assert.match(prompt, /divisible only by 1 and itself/);
});

test("ordinary questions with should still reach the model", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      say("Soup is a good weeknight dinner."),
      call("updatePreferences", { clock: "24h" }),
      say(""),
    ],
  });
  const { post, session } = await signedIn(t, model);
  const reply = await post(
    "chat.send",
    { message: "What should I cook tonight?" },
    session,
  );
  assert.equal(reply.body.text, "Soup is a good weeknight dinner.");
  assert.equal(reply.body.preview, undefined);
  const clock = await post(
    "chat.send",
    { message: "Use a 24-hour clock" },
    session,
  );
  assert.match(clock.body.text, /check the change below/i);
  assert.ok(clock.body.preview);
  assert.equal(model.doStreamCalls.length, 3);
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
