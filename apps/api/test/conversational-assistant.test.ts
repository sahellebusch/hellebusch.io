import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import type { MockLanguageModelV4 } from "ai/test";
import { mockChatModel } from "./helpers/chat-model";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { createApp } from "../src/app";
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
      headers: {
        cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
        "x-session-key": "",
      },
    };
  };
  const login = async (username: string, password: string) => {
    const result = await post("identity.login", { username, password });
    assert.equal(result.status, 200);
    return {
      cookie: result.headers.cookie,
      "x-session-key": result.body.sessionKey as string,
    };
  };
  return {
    post,
    sean: await login("sean", sean),
    kelly: await login("kelly", kelly),
  };
}

test("starting a new peptide treats morning as a time, then asks for periodicity", async (t) => {
  const question = "Should Selank repeat daily, or follow another schedule?";
  const model = mockChatModel({
    doGenerate: [
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
        dose: 200,
        unit: "mcg",
      }),
      say(question),
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
        dose: 200,
        unit: "mcg",
        pattern: "daily",
      }),
      say(
        "Here’s Selank at the amount you gave me. Check the card before I save it.",
      ),
    ],
  });
  const { post, sean } = await signedIn(t, model);

  const first = await post(
    "chat.send",
    { message: "starting selank today at 200mcg in the morning." },
    sean,
  );
  assert.equal(first.status, 200);
  assert.equal(first.body.preview, undefined);
  assert.equal(first.body.text, question);
  assert.doesNotMatch(first.body.text, /Save that peptide item first/);
  assert.equal(
    (await post("health.listItems", { kind: "peptide" }, sean)).body.items
      .length,
    0,
  );

  const second = await post(
    "chat.send",
    {
      message: "daily",
      history: [
        {
          role: "user",
          text: "starting selank today at 200mcg in the morning.",
        },
        { role: "assistant", text: first.body.text },
      ],
    },
    sean,
  );
  assert.equal(second.status, 200);
  assert.ok(second.body.preview);
  assert.equal(second.body.preview.title, "Add Selank");
  assert.match(second.body.text, /Check the card/);
  assert.equal(
    (await post("health.listCycles", { kind: "peptide" }, sean)).body.items
      .length,
    0,
  );

  const saved = await post(
    "chat.decide",
    { id: second.body.preview.id, confirm: true },
    sean,
  );
  assert.equal(saved.status, 200);
  const items = (await post("health.listItems", { kind: "peptide" }, sean)).body
    .items;
  const cycles = (await post("health.listCycles", { kind: "peptide" }, sean))
    .body.items;
  assert.equal(items[0].name, "Selank");
  assert.equal(items[0].defaultAmount, 200);
  assert.equal(cycles[0].dose, 200);
  assert.deepEqual(cycles[0].times, ["09:00"]);
  assert.equal(cycles[0].pattern, "daily");
});

test("a new peptide schedule without periodicity is not staged", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
        dose: 200,
        unit: "mcg",
        times: ["08:00"],
        pattern: "daily",
      }),
      say(
        "Should Selank repeat daily, on certain weekdays, or follow an on/off cycle?",
      ),
    ],
  });
  const { post, sean } = await signedIn(t, model);
  const reply = await post(
    "chat.send",
    { message: "starting selank today at 200mcg at 8 am" },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.preview, undefined);
  assert.match(reply.body.text, /repeat daily|on\/off cycle/i);
  assert.equal(
    (await post("health.listCycles", { kind: "peptide" }, sean)).body.items
      .length,
    0,
  );
});

test("regimen reads stay on the signed-in seat and a later answer can use them", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("getRegimen", { kind: "peptide", section: "items" }),
      say("You have Selank saved at 200 mcg."),
      call("getRegimen", { kind: "peptide", section: "items" }),
      say("You don’t have any peptides saved yet."),
    ],
  });
  const { post, sean, kelly } = await signedIn(t, model);
  const item = await post(
    "health.saveItem",
    { name: "Selank", defaultAmount: 200, unit: "mcg" },
    sean,
  );
  await post("chat.decide", { id: item.body.id, confirm: true }, sean);

  const seanRead = await post(
    "chat.send",
    { message: "What peptides do I have saved?" },
    sean,
  );
  assert.equal(seanRead.body.text, "You have Selank saved at 200 mcg.");
  const seanFacts = JSON.stringify(model.doStreamCalls[1]?.prompt);
  assert.match(seanFacts, /Selank/);
  assert.doesNotMatch(seanFacts, /"id"/);

  const kellyModelStart = model.doStreamCalls.length;
  const kellyRead = await post(
    "chat.send",
    { message: "What peptides do I have saved?" },
    kelly,
  );
  assert.equal(kellyRead.status, 200);
  assert.equal(kellyRead.body.text, "You don’t have any peptides saved yet.");
  const kellyFacts = JSON.stringify(
    model.doStreamCalls[kellyModelStart + 1]?.prompt,
  );
  assert.match(kellyFacts, /"items":\[\]/);
  assert.doesNotMatch(kellyFacts, /"name":"Selank"/);
});
