import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import type { MockLanguageModelV4 } from "ai/test";
import { mockChatModel } from "./helpers/chat-model";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { createUlid } from "@house/contract";
import { createApp } from "../src/app";
import { withTestStore } from "./helpers/fixtures";
import type { TestContext } from "./helpers/postgres";

function say(text: string, reasoning?: string): LanguageModelV4GenerateResult {
  return {
    content: [
      ...(reasoning ? [{ type: "reasoning" as const, text: reasoning }] : []),
      { type: "text", text },
    ],
    finishReason: { unified: "stop", raw: undefined },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
    warnings: [],
  };
}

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

async function signedIn(t: TestContext, model: MockLanguageModelV4) {
  const store = await withTestStore(t);
  const sean = `sean-${randomUUID()}-secret`;
  const kelly = `kelly-${randomUUID()}-secret`;
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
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
    };
  };
  const login = async (username: string, password: string) => {
    const result = await fetch(`${url}/api/v1/identity.login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(result.status, 200);
    const body = await result.json();
    return {
      cookie: result.headers.get("set-cookie")?.split(";")[0] ?? "",
      "x-session-key": body.sessionKey as string,
    };
  };
  return {
    url,
    post,
    sean: await login("sean", sean),
    kelly: await login("kelly", kelly),
  };
}

test("chat transcripts auto-save, reopen, continue, and stay seat-scoped", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      say(
        "See https://example.com/prime for a short definition.",
        "Recall the definition.",
      ),
      say("You asked what a prime number is."),
      say("A prime has exactly two distinct positive divisors."),
      call("updatePreferences", { clock: "24h" }),
      say("Here’s what I understood. Please check the change below."),
    ],
  });
  const { url, post, sean, kelly } = await signedIn(t, model);

  const streamed = await fetch(`${url}/api/v1/chat.stream`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:5173",
      cookie: sean.cookie,
      "x-session-key": sean["x-session-key"],
    },
    body: JSON.stringify({ message: "What is a prime number?" }),
  });
  assert.equal(streamed.status, 200);
  const payload = await streamed.text();
  assert.match(payload, /"type":"reply"/);
  const replyLine = payload
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.includes('"type":"reply"'));
  assert.ok(replyLine);
  const replyEvent = JSON.parse(replyLine.replace(/^data:\s*/, "")) as {
    reply?: { conversationId: string; turnId: string; text: string };
    json?: { reply: { conversationId: string; turnId: string; text: string } };
  };
  const streamedReply = replyEvent.reply ?? replyEvent.json?.reply;
  assert.ok(streamedReply?.conversationId);
  assert.ok(streamedReply?.turnId);

  const listed = await post("chat.listConversations", {}, sean);
  assert.equal(listed.status, 200);
  assert.equal(listed.body.items.length, 1);
  assert.equal(listed.body.items[0].id, streamedReply.conversationId);
  assert.equal(listed.body.items[0].title, "What is a prime number?");

  const opened = await post(
    "chat.getConversation",
    { id: streamedReply.conversationId },
    sean,
  );
  assert.equal(opened.status, 200);
  assert.equal(opened.body.turns.length, 1);
  assert.equal(opened.body.turns[0].question, "What is a prime number?");
  assert.match(opened.body.turns[0].text, /short definition/);
  assert.equal(
    opened.body.turns[0].activity?.thinking,
    "Recall the definition.",
  );
  assert.equal(
    opened.body.turns[0].sources?.[0]?.url,
    "https://example.com/prime",
  );

  const follow = await post(
    "chat.send",
    {
      message: "What did I just ask?",
      conversationId: streamedReply.conversationId,
    },
    sean,
  );
  assert.equal(follow.status, 200);
  assert.equal(follow.body.conversationId, streamedReply.conversationId);
  assert.equal(follow.body.text, "You asked what a prime number is.");
  const prompt = JSON.stringify(model.doStreamCalls[1]?.prompt);
  assert.match(prompt, /What is a prime number\?/);

  const continued = await post(
    "chat.getConversation",
    { id: streamedReply.conversationId },
    sean,
  );
  assert.equal(continued.body.turns.length, 2);

  const renamed = await post(
    "chat.renameConversation",
    { id: streamedReply.conversationId, title: "  Prime numbers  " },
    sean,
  );
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.id, streamedReply.conversationId);
  assert.equal(renamed.body.title, "Prime numbers");
  const renamedList = await post("chat.listConversations", {}, sean);
  assert.equal(renamedList.body.items[0].title, "Prime numbers");
  const renamedChat = await post(
    "chat.getConversation",
    { id: streamedReply.conversationId },
    sean,
  );
  assert.equal(renamedChat.body.title, "Prime numbers");

  const afterRename = await post(
    "chat.send",
    {
      message: "Keep going",
      conversationId: streamedReply.conversationId,
    },
    sean,
  );
  assert.equal(afterRename.status, 200);
  const keptTitle = await post(
    "chat.getConversation",
    { id: streamedReply.conversationId },
    sean,
  );
  assert.equal(keptTitle.body.title, "Prime numbers");
  assert.equal(keptTitle.body.turns.length, 3);

  const blankRename = await post(
    "chat.renameConversation",
    { id: streamedReply.conversationId, title: "   " },
    sean,
  );
  assert.equal(blankRename.status, 400);
  const extraRename = await post(
    "chat.renameConversation",
    {
      id: streamedReply.conversationId,
      title: "Prime numbers",
      seat: 2,
    },
    sean,
  );
  assert.equal(extraRename.status, 400);
  const hiddenRename = await post(
    "chat.renameConversation",
    { id: streamedReply.conversationId, title: "Kelly chat" },
    kelly,
  );
  assert.equal(hiddenRename.status, 404);
  assert.equal(hiddenRename.body.message, "That chat is unavailable.");

  const preview = await post(
    "chat.send",
    { message: "Use a 24-hour clock" },
    sean,
  );
  assert.ok(preview.body.preview);
  const decided = await post(
    "chat.decide",
    { id: preview.body.preview.id, confirm: true },
    sean,
  );
  assert.equal(decided.status, 200);
  const decidedChat = await post(
    "chat.getConversation",
    { id: preview.body.conversationId },
    sean,
  );
  assert.equal(decidedChat.body.turns[0].outcome, "Change saved");

  const hidden = await post(
    "chat.getConversation",
    { id: streamedReply.conversationId },
    kelly,
  );
  assert.equal(hidden.status, 404);
  assert.equal(hidden.body.message, "That chat is unavailable.");
  const kellyList = await post("chat.listConversations", {}, kelly);
  assert.deepEqual(kellyList.body.items, []);

  const missing = await post(
    "chat.getConversation",
    { id: createUlid() },
    sean,
  );
  assert.equal(missing.status, 404);

  const rejected = await post(
    "chat.send",
    {
      message: "Hello",
      history: [{ role: "user", text: "Hello" }],
    },
    sean,
  );
  assert.equal(rejected.status, 400);
});

test("chat accepts markdown messages up to 10000 characters", async (t) => {
  const model = mockChatModel({
    doGenerate: [say("Saved that routine draft.")],
  });
  const { post, sean } = await signedIn(t, model);
  const message = `## Push day\n${"- Bench press 3x8\n".repeat(40)}`.trim();
  assert.ok(message.length > 500);
  assert.ok(message.length <= 10_000);

  const sent = await post("chat.send", { message }, sean);
  assert.equal(sent.status, 200);
  assert.equal(sent.body.text, "Saved that routine draft.");

  const listed = await post("chat.listConversations", {}, sean);
  assert.equal(listed.status, 200);
  assert.equal(listed.body.items[0].title, message.slice(0, 500).trim());
  assert.ok(listed.body.items[0].title.length <= 500);

  const opened = await post(
    "chat.getConversation",
    { id: sent.body.conversationId },
    sean,
  );
  assert.equal(opened.status, 200);
  assert.equal(opened.body.turns[0].question, message);

  const tooLong = await post(
    "chat.send",
    { message: "a".repeat(10_001) },
    sean,
  );
  assert.equal(tooLong.status, 400);
});
