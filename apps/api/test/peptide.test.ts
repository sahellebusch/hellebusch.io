import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { calculateDilution, createUlid } from "@house/contract";
import { createApp } from "../src/app";
import { CalendarDomainService } from "../src/domains/health/domain/services/calendar.service";
import { type TestDatabaseFixture, withTestStore } from "./helpers/fixtures";

const calendar = new CalendarDomainService();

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

async function provision(store: TestDatabaseFixture) {
  const sean = randomUUID(),
    kelly = randomUUID();
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
  });
  return { sean, kelly };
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

test("dilution math matches the U-100 worked example and rejects logged-out use", async (t) => {
  const result = calculateDilution({
    vialMg: 10,
    diluentMl: 2,
    dose: 500,
    doseUnit: "mcg",
  });
  assert.equal(result.concentrationMgPerMl, 5);
  assert.equal(result.drawMl, 0.1);
  assert.equal(result.syringeUnits, 10);
  assert.equal(result.dosesPerVial, 20);
  assert.throws(() =>
    calculateDilution({
      vialMg: 0,
      diluentMl: 2,
      dose: 500,
      doseUnit: "mcg",
    }),
  );
  const store = await withTestStore(t);
  await provision(store);
  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());
  assert.equal(
    (
      await post("health.calculateDilution", {
        vialMg: 10,
        diluentMl: 2,
        dose: 500,
        doseUnit: "mcg",
      })
    ).status,
    401,
  );
});

test("peptide logs stay in owner scope; chat mix writes need confirmation", async (t) => {
  const store = await withTestStore(t);
  const { sean, kelly } = await provision(store);
  const model = new MockLanguageModelV4({
    doGenerate: [
      call("saveItem", {
        name: "Morning Blend",
        defaultAmount: 500,
        unit: "mcg",
      }),
      say(""),
      call("saveMix", {
        item: "Morning Blend",
        vialMg: 10,
        diluentMl: 2,
      }),
      say(""),
    ],
  });
  const app = await createApp(store, model);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());
  const a = (await post("identity.login", { username: "sean", password: sean }))
    .headers;
  const b = (
    await post("identity.login", { username: "kelly", password: kelly })
  ).headers;
  const itemPreview = await post(
    "chat.send",
    { message: "Save peptide Morning Blend 500 mcg" },
    a,
  );
  assert.equal(itemPreview.status, 200);
  assert.equal(
    (await post("health.listItems", { kind: "peptide" }, a)).body.items.length,
    0,
  );
  assert.equal(
    (
      await post(
        "chat.decide",
        { id: itemPreview.body.preview.id, confirm: true },
        a,
      )
    ).status,
    200,
  );
  const savedItem = (await post("health.listItems", { kind: "peptide" }, a))
    .body.items[0];
  const mixPreview = await post(
    "chat.send",
    { message: "Save mix for Morning Blend 10 mg in 2 ml" },
    a,
  );
  assert.ok(mixPreview.body.preview);
  assert.equal(
    (await post("health.listMixes", { kind: "peptide" }, a)).body.items.length,
    0,
  );
  await post(
    "chat.decide",
    { id: mixPreview.body.preview.id, confirm: true },
    a,
  );
  await store.seedCycle(
    1,
    {
      kind: "peptide",
      name: "Morning",
      times: ["08:00"],
      pattern: "daily",
      start: calendar.localDate("America/Boise"),
      end: null,
      window: { on: 5, off: 2 },
      item: "Morning Blend",
      dose: 500,
      unit: "mcg",
    },
    savedItem.id,
  );
  const view = await post("health.getToday", { kind: "peptide" }, a);
  assert.equal(view.status, 200);
  assert.equal(view.body.doses.length, 1);
  assert.equal(view.body.doses[0].drawUnits, 10);
  const logged = await post(
    "health.logDose",
    {
      itemId: view.body.doses[0].occurrence.itemId,
      occurrenceId: view.body.doses[0].occurrence.id,
      mixId: view.body.doses[0].mixId,
    },
    a,
  );
  assert.equal(logged.status, 200);
  assert.equal(logged.body.doses[0].occurrence.status, "done");
  assert.equal(
    (await post("health.getToday", { kind: "peptide" }, b)).body.doses.length,
    0,
  );
  assert.equal(
    (await post("health.listMyStreaks", {}, a)).body.items[0].current,
    1,
  );
  const household = await post("health.listHouseholdStreaks", {}, a);
  assert.equal(household.body.items.length, 2);
  assert.equal(JSON.stringify(household.body).includes("Morning Blend"), false);
});

test("a due peptide dose becomes missed after the local day", async (t) => {
  const store = await withTestStore(t);
  const { sean } = await provision(store);
  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());
  const a = (await post("identity.login", { username: "sean", password: sean }))
    .headers;
  const yesterday = calendar.addDays(calendar.localDate("America/Boise"), -1);
  const itemId = createUlid();
  await store.seedItem(1, {
    id: itemId,
    kind: "peptide",
    name: "Morning Blend",
    defaultAmount: 500,
    unit: "mcg",
    notes: "",
  });
  await store.seedCycle(
    1,
    {
      kind: "peptide",
      name: "Morning",
      times: ["08:00"],
      pattern: "daily",
      start: yesterday,
      end: null,
      window: null,
      item: "Morning Blend",
      dose: 500,
      unit: "mcg",
    },
    itemId,
  );
  const history = await post("health.listHistory", { kind: "peptide" }, a);
  assert.equal(history.status, 200);
  assert.ok(
    history.body.items.some(
      (event: { kind: string }) => event.kind === "missed",
    ),
  );
  assert.equal(
    (await post("health.listMyStreaks", {}, a)).body.items[0].current,
    0,
  );
});
