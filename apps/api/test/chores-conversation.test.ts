import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import type { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { DateTime } from "luxon";
import { createApp } from "../src/app";
import { mockChatModel } from "./helpers/chat-model";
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

function assertHelpful(text: string) {
  assert.doesNotMatch(
    text,
    /open the chores form|chores page|fill (in |out )?a form|use the chores/i,
  );
}

function localToday() {
  return DateTime.now().setZone("America/Boise").toISODate()!;
}

async function signedIn(t: TestContext, model: MockLanguageModelV4) {
  const store = await withTestStore(t);
  const sean = `sean-${randomUUID()}-secret`;
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(`kelly-${randomUUID()}-secret`),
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
    post,
    sean: {
      cookie: login.cookie,
      "x-session-key": login.body.sessionKey as string,
    },
  };
}

async function saveDueChore(
  post: Awaited<ReturnType<typeof signedIn>>["post"],
  sean: Record<string, string>,
) {
  const saved = await post(
    "chores.save",
    {
      name: "Water plants",
      interval: { count: 4, unit: "days" },
      firstDueOn: localToday(),
    },
    sean,
  );
  assert.equal(saved.status, 200);
  return saved.body.id as string;
}

test("chat lists due chores without sending people to the form", async (t) => {
  const model = mockChatModel({
    doGenerate: [call("getChoresToday", {}), say("Water plants is due today.")],
  });
  const { post, sean } = await signedIn(t, model);
  await saveDueChore(post, sean);

  const reply = await post(
    "chat.send",
    { message: "What chores are due?" },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.match(reply.body.text, /water plants/i);
  assertHelpful(reply.body.text);
  assert.equal(reply.body.preview, undefined);
});

test("chat asks for a missing interval and does not invent daily", async (t) => {
  const model = mockChatModel({
    doGenerate: [say("How often should watering the plants repeat?")],
  });
  const { post, sean } = await signedIn(t, model);

  const reply = await post(
    "chat.send",
    { message: "Add a chore to water the plants." },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.match(reply.body.text, /how often/i);
  assert.equal(reply.body.preview, undefined);
  assertHelpful(reply.body.text);
  assert.equal(
    (await post("chores.getBoard", {}, sean)).body.dueToday.length,
    0,
  );
});

test("chat create saves the chore immediately", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("saveChore", {
        name: "Water plants",
        interval: { count: 4, unit: "days" },
        firstDueOn: localToday(),
      }),
      say("Water plants is on the board, due today."),
    ],
  });
  const { post, sean } = await signedIn(t, model);

  const reply = await post(
    "chat.send",
    {
      message: "Add a chore to water the plants every 4 days, first due today.",
    },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.preview, undefined);
  assertHelpful(reply.body.text);
  assert.equal(
    (await post("chores.getBoard", {}, sean)).body.dueToday[0].name,
    "Water plants",
  );
});

test("chat create saves a to-do with the stated details", async (t) => {
  const today = localToday();
  const model = mockChatModel({
    doGenerate: [
      call("saveTodo", {
        title: "Pick up fresh cilantro and limes",
        notes: "Grab 2 bunches if they look fresh.",
        dueOn: today,
        category: "errand",
        ownerSeat: 1,
      }),
      say("Cilantro and limes are on the to-do list for today."),
    ],
  });
  const { post, sean } = await signedIn(t, model);

  const reply = await post(
    "chat.send",
    {
      message:
        "Add a to-do for me to pick up fresh cilantro and limes today. Errand. Grab 2 bunches if they look fresh.",
    },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.preview, undefined);
  assertHelpful(reply.body.text);
  const listed = await post("chores.listTodos", {}, sean);
  assert.equal(listed.body.open[0].title, "Pick up fresh cilantro and limes");
  assert.equal(listed.body.open[0].dueOn, today);
  assert.equal(listed.body.open[0].category, "errand");
  assert.equal(listed.body.open[0].ownerSeat, 1);
  assert.equal(listed.body.open[0].notes, "Grab 2 bunches if they look fresh.");
});

test("chat complete is immediate", async (t) => {
  let step = 0;
  let postBoard: Awaited<ReturnType<typeof signedIn>>["post"] | undefined;
  let seanHeaders: Record<string, string> | undefined;
  const model = mockChatModel({
    doGenerate: async () => {
      if (step === 0) {
        step += 1;
        return call("getChoreBoard", {});
      }
      if (step === 1) {
        step += 1;
        const board = await postBoard!("chores.getBoard", {}, seanHeaders);
        return call("completeChore", { id: board.body.dueToday[0].id });
      }
      return say("Water plants is done.");
    },
  });
  const { post, sean } = await signedIn(t, model);
  postBoard = post;
  seanHeaders = sean;
  await saveDueChore(post, sean);

  const reply = await post(
    "chat.send",
    { message: "Mark watering the plants done." },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.preview, undefined);
  assert.match(reply.body.text, /done/i);
  assertHelpful(reply.body.text);
  assert.equal(
    (await post("chores.getBoard", {}, sean)).body.dueToday.length,
    0,
  );
});

test("chat undo reopens a completed chore", async (t) => {
  let step = 0;
  let choreId = "";
  const model = mockChatModel({
    doGenerate: async () => {
      if (step === 0) {
        step += 1;
        return call("undoCompleteChore", { id: choreId });
      }
      return say("Water plants is back on today's list.");
    },
  });
  const { post, sean } = await signedIn(t, model);
  choreId = await saveDueChore(post, sean);
  assert.equal(
    (await post("chores.complete", { id: choreId }, sean)).status,
    200,
  );

  const reply = await post(
    "chat.send",
    { message: "Undo watering the plants." },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.preview, undefined);
  assertHelpful(reply.body.text);
  assert.equal(
    (await post("chores.getBoard", {}, sean)).body.dueToday[0].id,
    choreId,
  );
});
