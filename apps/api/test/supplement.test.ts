import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { createApp } from "../src/app";
import { type TestDatabaseFixture, withTestStore } from "./helpers/postgres";

async function provision(store: TestDatabaseFixture) {
  const sean = randomUUID();
  const kelly = randomUUID();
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

test("supplements save, isolate Today/History/Cycles from peptides, reject mixes, and keep independent streaks", async (t) => {
  const store = await withTestStore(t);
  const { sean } = await provision(store);
  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());
  const auth = (
    await post("identity.login", { username: "sean", password: sean })
  ).headers;

  // Peptide items reject count-based supplement units.
  const badPeptideUnit = await post(
    "health.saveItem",
    {
      kind: "peptide",
      name: "BPC-157",
      defaultAmount: 2,
      unit: "capsule",
    },
    auth,
  );
  assert.equal(badPeptideUnit.status, 400);

  // Save a peptide item + cycle named "Morning" and a supplement item + cycle also named "Morning".
  const peptideItem = await post(
    "health.saveItem",
    {
      kind: "peptide",
      name: "Morning",
      defaultAmount: 500,
      unit: "mcg",
    },
    auth,
  );
  assert.equal(peptideItem.status, 200);
  assert.equal(peptideItem.body.title, "Add peptide");
  await post("chat.decide", { id: peptideItem.body.id, confirm: true }, auth);

  const supplementItem = await post(
    "health.saveItem",
    {
      kind: "supplement",
      name: "Vitamin D3",
      defaultAmount: 5000,
      unit: "IU",
      notes: "With breakfast",
    },
    auth,
  );
  assert.equal(supplementItem.status, 200);
  assert.equal(supplementItem.body.title, "Add supplement");
  await post(
    "chat.decide",
    { id: supplementItem.body.id, confirm: true },
    auth,
  );

  const magnesiumItem = await post(
    "health.saveItem",
    {
      kind: "supplement",
      name: "Magnesium Glycinate",
      defaultAmount: 2,
      unit: "capsule",
    },
    auth,
  );
  assert.equal(magnesiumItem.status, 200);
  await post("chat.decide", { id: magnesiumItem.body.id, confirm: true }, auth);

  // Mixes are rejected for supplements.
  const mixForSupplement = await post(
    "health.saveMix",
    { item: "Vitamin D3", vialMg: 10, diluentMl: 2 },
    auth,
  );
  assert.equal(mixForSupplement.status, 400);
  assert.match(mixForSupplement.body.message, /only supported for peptide/i);

  // Supplement cycle cannot attach to a peptide-only item unless a supplement with that name exists.
  const wrongKindCycle = await post(
    "health.saveCycle",
    {
      kind: "supplement",
      name: "PeptideRef",
      times: ["08:00"],
      pattern: "daily",
      item: "Morning",
    },
    auth,
  );
  assert.equal(wrongKindCycle.status, 400);
  assert.match(wrongKindCycle.body.message, /Save that supplement item first/);

  // Create both a peptide "Morning" cycle and a supplement "Morning" cycle + "Evening" cycle.
  const peptideMix = await post(
    "health.saveMix",
    { item: "Morning", vialMg: 10, diluentMl: 2 },
    auth,
  );
  await post("chat.decide", { id: peptideMix.body.id, confirm: true }, auth);

  const peptideCycle = await post(
    "health.saveCycle",
    {
      kind: "peptide",
      name: "Morning",
      times: ["07:30"],
      pattern: "daily",
      item: "Morning",
      dose: 500,
      unit: "mcg",
    },
    auth,
  );
  assert.equal(peptideCycle.status, 200);
  await post("chat.decide", { id: peptideCycle.body.id, confirm: true }, auth);

  const supplementMorningCycle = await post(
    "health.saveCycle",
    {
      kind: "supplement",
      name: "Morning",
      times: ["08:00"],
      pattern: "daily",
      item: "Vitamin D3",
      dose: 5000,
      unit: "IU",
    },
    auth,
  );
  assert.equal(supplementMorningCycle.status, 200);
  await post(
    "chat.decide",
    { id: supplementMorningCycle.body.id, confirm: true },
    auth,
  );

  const supplementEveningCycle = await post(
    "health.saveCycle",
    {
      kind: "supplement",
      name: "Evening",
      times: ["21:00"],
      pattern: "daily",
      item: "Magnesium Glycinate",
      dose: 2,
      unit: "capsule",
    },
    auth,
  );
  assert.equal(supplementEveningCycle.status, 200);
  await post(
    "chat.decide",
    { id: supplementEveningCycle.body.id, confirm: true },
    auth,
  );

  // List endpoints filter strictly by kind.
  const peptideItems = await post(
    "health.listItems",
    { kind: "peptide" },
    auth,
  );
  const supplementItems = await post(
    "health.listItems",
    { kind: "supplement" },
    auth,
  );
  assert.deepEqual(
    peptideItems.body.items.map((row: { name: string }) => row.name),
    ["Morning"],
  );
  assert.deepEqual(
    supplementItems.body.items.map((row: { name: string }) => row.name),
    ["Vitamin D3", "Magnesium Glycinate"],
  );

  const peptideCycles = await post(
    "health.listCycles",
    { kind: "peptide" },
    auth,
  );
  const supplementCycles = await post(
    "health.listCycles",
    { kind: "supplement" },
    auth,
  );
  assert.equal(peptideCycles.body.items.length, 1);
  assert.equal(supplementCycles.body.items.length, 2);

  // Today views are isolated by kind; supplement Today has no mixes or draw math.
  const peptideToday = await post("health.getToday", { kind: "peptide" }, auth);
  const supplementToday = await post(
    "health.getToday",
    { kind: "supplement" },
    auth,
  );
  assert.equal(peptideToday.body.doses.length, 1);
  assert.equal(peptideToday.body.mixes.length, 1);
  assert.equal(peptideToday.body.doses[0].drawUnits, 10);

  assert.equal(supplementToday.body.doses.length, 2);
  assert.equal(supplementToday.body.mixes.length, 0);
  assert.equal(supplementToday.body.doses[0].mixId, null);
  assert.equal(supplementToday.body.doses[0].drawUnits, null);
  assert.equal(supplementToday.body.doses[0].drawMl, null);

  // Log the peptide dose so peptide streak becomes 1.
  const peptideLogged = await post(
    "health.logDose",
    {
      itemId: peptideToday.body.doses[0].occurrence.itemId,
      occurrenceId: peptideToday.body.doses[0].occurrence.id,
      mixId: peptideToday.body.doses[0].mixId,
    },
    auth,
  );
  assert.equal(peptideLogged.status, 200);
  assert.equal(peptideLogged.body.streak.current, 1);

  // Log one supplement dose and skip the second supplement dose:
  // supplement streak becomes 0, while peptide streak stays 1!
  const firstSupp = supplementToday.body.doses[0];
  const secondSupp = supplementToday.body.doses[1];

  // Passing a mixId when logging a supplement is rejected.
  const badMixOnSupp = await post(
    "health.logDose",
    {
      itemId: firstSupp.occurrence.itemId,
      occurrenceId: firstSupp.occurrence.id,
      mixId: peptideToday.body.doses[0].mixId,
    },
    auth,
  );
  assert.equal(badMixOnSupp.status, 400);

  const suppLogged = await post(
    "health.logDose",
    {
      itemId: firstSupp.occurrence.itemId,
      occurrenceId: firstSupp.occurrence.id,
    },
    auth,
  );
  assert.equal(suppLogged.status, 200);
  assert.equal(suppLogged.body.doses.length, 2);
  assert.equal(suppLogged.body.doses[0].occurrence.status, "done");

  const suppSkipped = await post(
    "health.skipDose",
    { occurrenceId: secondSupp.occurrence.id, reason: "Out of stock" },
    auth,
  );
  assert.equal(suppSkipped.status, 200);
  assert.equal(suppSkipped.body.streak.current, 0);

  // Verify peptide streak is untouched by the skipped supplement.
  const myStreaks = await post("health.listMyStreaks", {}, auth);
  assert.equal(myStreaks.status, 200);
  assert.deepEqual(myStreaks.body.items, [
    { track: "health.peptide", current: 1, longest: 1 },
    { track: "health.supplement", current: 0, longest: 0 },
  ]);

  // Complete the skipped supplement via void + logDose and verify supplement streak reaches 1.
  const suppLogs = (await post("health.listLogs", { kind: "supplement" }, auth))
    .body.items;
  const skippedLog = suppLogs.find(
    (row: { occurrenceId: string | null }) =>
      row.occurrenceId === secondSupp.occurrence.id,
  );
  const voidedSuppHistory = await post(
    "health.correctLog",
    { logId: skippedLog.id, void: true },
    auth,
  );
  assert.equal(voidedSuppHistory.status, 200);
  assert.equal(voidedSuppHistory.body.items[0].kind, "voided");

  const finishedSupp = await post(
    "health.logDose",
    {
      itemId: secondSupp.occurrence.itemId,
      occurrenceId: secondSupp.occurrence.id,
    },
    auth,
  );
  assert.equal(finishedSupp.status, 200);
  assert.equal(finishedSupp.body.streak.current, 1);

  const householdSupp = await post(
    "health.listHouseholdStreaks",
    { kind: "supplement" },
    auth,
  );
  assert.equal(householdSupp.status, 200);
  assert.equal(householdSupp.body.items[0].current, 1);
  assert.equal(
    JSON.stringify(householdSupp.body).includes("Vitamin D3"),
    false,
  );

  // History is isolated by kind and supports exact itemId filtering.
  const suppHistory = await post(
    "health.listHistory",
    { kind: "supplement" },
    auth,
  );
  const pepHistory = await post(
    "health.listHistory",
    { kind: "peptide" },
    auth,
  );
  assert.ok(
    suppHistory.body.items.some((e: { summary: string }) =>
      e.summary.includes("Saved supplement Vitamin D3"),
    ),
  );
  assert.equal(
    suppHistory.body.items.some((e: { summary: string }) =>
      e.summary.includes("Saved mix"),
    ),
    false,
  );
  assert.ok(
    pepHistory.body.items.some((e: { summary: string }) =>
      e.summary.includes("Saved peptide Morning"),
    ),
  );
  assert.equal(
    pepHistory.body.items.some((e: { summary: string }) =>
      e.summary.includes("Vitamin D3"),
    ),
    false,
  );

  // Filtering history by Vitamin D3 itemId excludes Magnesium Glycinate events.
  const d3Id = supplementItems.body.items[0].id;
  const d3History = await post(
    "health.listHistory",
    { kind: "supplement", itemId: d3Id },
    auth,
  );
  assert.equal(d3History.status, 200);
  assert.ok(d3History.body.items.length >= 2);
  assert.equal(
    d3History.body.items.some((e: { summary: string }) =>
      e.summary.includes("Magnesium"),
    ),
    false,
  );
});
