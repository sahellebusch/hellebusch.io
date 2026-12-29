import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import type { MockLanguageModelV4 } from "ai/test";
import { mockChatModel } from "./helpers/chat-model";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { calculateDilution, convertSyringeUnitsToMass } from "@house/contract";
import { createApp } from "../src/app";
import { ChatCycleIntentDomainService } from "../src/domains/chat/domain/services/chat-cycle-intent.service";
import { ChatGuardrailsDomainService } from "../src/domains/chat/domain/services/chat-guardrails.service";
import { CalendarDomainService } from "../src/domains/health/domain/services/calendar.service";
import { DilutionConversionDomainService } from "../src/domains/health/domain/services/dilution-conversion.service";
import { type TestDatabaseFixture, withTestStore } from "./helpers/fixtures";
import type { TestContext } from "./helpers/postgres";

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
  const sean = `sean-${randomUUID()}-secret`;
  const kelly = `kelly-${randomUUID()}-secret`;
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
  });
  return { sean, kelly };
}

async function bootHarness(t: TestContext, model?: MockLanguageModelV4) {
  const store = await withTestStore(t);
  const credentials = await provision(store);
  const app = await createApp(store, model);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const baseUrl = await app.getUrl();

  const post = async (
    action: string,
    input: object = {},
    headers: Record<string, string> = {},
  ) => {
    const res = await fetch(`${baseUrl}/api/v1/${action}`, {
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
      status: res.status,
      body,
      headers: {
        cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
        "x-session-key": body.sessionKey ?? "",
      },
    };
  };

  return { store, credentials, post };
}

test("inverse dilution domain math round-trips cleanly with Today U-100 markings and normalizes chat cycle intent", () => {
  const conversion = new DilutionConversionDomainService();
  const intentService = new ChatCycleIntentDomainService();
  const guardrails = new ChatGuardrailsDomainService();

  for (const sample of [
    {
      vialMg: 10,
      diluentMl: 2,
      units: 2,
      expectedDose: 100,
      expectedUnit: "mcg",
    },
    {
      vialMg: 5,
      diluentMl: 2,
      units: 10,
      expectedDose: 250,
      expectedUnit: "mcg",
    },
    {
      vialMg: 10,
      diluentMl: 1,
      units: 25,
      expectedDose: 2.5,
      expectedUnit: "mg",
    },
    {
      vialMg: 5,
      diluentMl: 3,
      units: 10,
      expectedDose: 166.6667,
      expectedUnit: "mcg",
    },
  ] as const) {
    const domainResult = conversion.convertSyringeUnitsToMass({
      vialMg: sample.vialMg,
      diluentMl: sample.diluentMl,
      syringeUnits: sample.units,
    });
    const contractResult = convertSyringeUnitsToMass({
      vialMg: sample.vialMg,
      diluentMl: sample.diluentMl,
      syringeUnits: sample.units,
    });
    assert.equal(domainResult.dose, sample.expectedDose);
    assert.equal(domainResult.unit, sample.expectedUnit);
    assert.equal(contractResult.dose, sample.expectedDose);
    assert.equal(contractResult.unit, sample.expectedUnit);

    const roundTrip = calculateDilution({
      vialMg: sample.vialMg,
      diluentMl: sample.diluentMl,
      dose: domainResult.dose,
      doseUnit: domainResult.unit,
    });
    assert.ok(Math.abs(roundTrip.syringeUnits - sample.units) < 0.001);
  }

  assert.throws(
    () =>
      conversion.convertSyringeUnitsToMass({
        vialMg: 10,
        diluentMl: 2,
        syringeUnits: 250,
      }),
    /exceeds the 2 ml vial volume/,
  );

  // IU and non-U100 syringes are never treated as U-100 syringe units.
  assert.match(
    guardrails.checkBlockedPrompt(
      "add Selank 2 weeks on, 1 week off, 200 IU",
    ) ?? "",
    /IU \(International Units\) isn’t the same as U-100 syringe units/,
  );
  assert.match(
    guardrails.checkBlockedPrompt("add Selank 2 units on a U-40 syringe") ?? "",
    /only supports U-100 syringes/,
  );

  // Follow-up chain carries week windows and syringe units while blocking guessed times/doses/concentrations.
  const turn1Intent = intentService.extractIntent(
    "add Selank 2 weeks on, 1 week off, 2 units",
  );
  const cleanedTurn1 = intentService.reconcileSaveCyclePatch(
    {
      name: "Selank",
      times: ["08:00"], // Model tried to guess a time not stated by user
      window: { on: 2, off: 1 }, // Model passed raw week numbers instead of days
      dose: 999, // Model tried to invent its own dose math
      unit: "mcg",
    },
    turn1Intent,
  );
  assert.equal(cleanedTurn1.times, undefined);
  assert.deepEqual(cleanedTurn1.window, { on: 14, off: 7 });
  assert.equal(cleanedTurn1.syringeUnits, 2);
  assert.equal(cleanedTurn1.dose, undefined);

  assert.throws(
    () =>
      intentService.reconcileSaveCyclePatch(
        {
          name: "Selank",
          syringeUnits: 2,
          mix: { vialMg: 10, diluentMl: 2 },
        },
        turn1Intent,
      ),
    /won’t guess a concentration/,
  );

  // Regression: when Grok passes `window: null` on a follow-up turn after a free-form
  // clarification reply, the earlier 2-weeks-on / 1-week-off window is preserved instead of becoming Continuous.
  const followUpIntent = intentService.extractIntent("10 mg in 2 ml at 8 am", [
    { role: "user", text: "add selank 2 weeks on, 1 week off, 4 units" },
    {
      role: "assistant",
      text: "To set up Selank, let me know the mg/ml mix and what time you want to take it?",
    },
  ]);
  const reconciledFollowUp = intentService.reconcileSaveCyclePatch(
    {
      name: "selank",
      item: "selank",
      times: ["08:00"],
      window: null,
      end: null,
    },
    followUpIntent,
  );
  assert.deepEqual(reconciledFollowUp.window, { on: 14, off: 7 });
  assert.equal(reconciledFollowUp.syringeUnits, 4);
  assert.deepEqual(reconciledFollowUp.mix, { vialMg: 10, diluentMl: 2 });
  assert.equal(reconciledFollowUp.end, undefined);

  const dailyIntent = intentService.extractIntent("8 am, daily");
  assert.equal(dailyIntent.explicitPattern, "daily");
  const guessedDaily = intentService.reconcileSaveCyclePatch(
    { name: "Selank", times: ["08:00"], pattern: "daily" },
    intentService.extractIntent("starting selank today at 200mcg"),
  );
  assert.equal(guessedDaily.pattern, undefined);
  const weekdayIntent = intentService.extractIntent(
    "Schedule Morning on Mon, Wed, Fri at 8 am",
  );
  assert.deepEqual(weekdayIntent.explicitPattern, {
    days: ["Mon", "Wed", "Fri"],
  });
  assert.deepEqual(weekdayIntent.explicitTimes, ["08:00"]);
  assert.equal(weekdayIntent.daypartTimesOnly, false);

  const morningIntent = intentService.extractIntent(
    "starting selank today at 200mcg in the morning.",
  );
  assert.deepEqual(morningIntent.explicitTimes, ["09:00"]);
  assert.equal(morningIntent.daypartTimesOnly, true);
  const morningPatch = intentService.reconcileSaveCyclePatch(
    { name: "Selank", times: ["08:00"] },
    morningIntent,
  );
  assert.deepEqual(morningPatch.times, ["09:00"]);
  const namedMorning = intentService.extractIntent("Move Morning to 7:30 am");
  assert.deepEqual(namedMorning.explicitTimes, ["07:30"]);
});

test("Selank chat exchange asks only for time, reviews U-100 conversion, preserves item default, and keeps mass fixed when a later mix changes", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      // Turn 1: user says "add Selank 2 weeks on, 1 week off, 2 units"
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
        window: { on: 14, off: 7 },
        syringeUnits: 2,
      }),
      say(""),
      // Turn 2: user replies "8 am" (even if model omits window/units, follow-up intent carries them)
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
        times: ["08:00"],
      }),
      say(""),
      // Later: existing schedule time reuse with two active mixes -> clarifies mix first, then updates without needing time
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
        window: { on: 7, off: 7 },
        syringeUnits: 2,
      }),
      say(""),
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
      }),
      say(""),
      // Seat 2 (Kelly) tries the same request without having Sean's mix
      call("saveCycle", {
        name: "Selank",
        item: "Selank",
        window: { on: 14, off: 7 },
        syringeUnits: 2,
      }),
      say(""),
    ],
  });

  const { credentials, post } = await bootHarness(t, model);
  const sean = (
    await post("identity.login", {
      username: "sean",
      password: credentials.sean,
    })
  ).headers;
  const kelly = (
    await post("identity.login", {
      username: "kelly",
      password: credentials.kelly,
    })
  ).headers;

  // Seed Sean's saved Selank item (default 250 mcg) and one active mix (10 mg in 2 ml = 5 mg/ml).
  const saveSelank = await post(
    "health.saveItem",
    { name: "Selank", defaultAmount: 250, unit: "mcg" },
    sean,
  );
  await post("chat.decide", { id: saveSelank.body.id, confirm: true }, sean);

  const saveMix1 = await post(
    "health.saveMix",
    { item: "Selank", vialMg: 10, diluentMl: 2 },
    sean,
  );
  await post("chat.decide", { id: saveMix1.body.id, confirm: true }, sean);

  // Turn 1: asks for Today time with exact conversational phrasing; nothing saved.
  const turn1Question = "add Selank 2 weeks on, 1 week off, 2 units";
  const turn1 = await post("chat.send", { message: turn1Question }, sean);
  assert.equal(turn1.status, 200);
  assert.equal(
    turn1.body.text,
    "Selank: 14 days on, 7 days off. What time should I put it on Today? You can say ‘morning’ or ‘8 am’.",
  );
  assert.equal(turn1.body.preview, undefined);
  assert.equal(
    (await post("health.listCycles", { kind: "peptide" }, sean)).body.items
      .length,
    0,
  );

  // Turn 2: reply "8 am" stages a single review showing selected mix, U-100 markings, draw ml, mass, time, and cycle.
  const turn2 = await post(
    "chat.send",
    {
      message: "8 am",
      history: [
        { role: "user", text: turn1Question },
        { role: "assistant", text: turn1.body.text },
      ],
    },
    sean,
  );
  assert.equal(turn2.status, 200);
  assert.match(turn2.body.text, /check the change below/i);
  assert.ok(turn2.body.preview);

  assert.equal(turn2.body.preview.title, "Schedule Selank");
  assert.deepEqual(turn2.body.preview.changes, [
    {
      label: "Saved vial mix",
      before: "",
      after: "10 mg in 2 ml (5 mg/ml)",
    },
    {
      label: "Dose",
      before: "",
      after: "2 units on a U-100 syringe (0.02 ml) = 100 mcg",
    },
    {
      label: "Schedule",
      before: "",
      after: "Daily at 8:00 AM · 14 days on, 7 days off",
    },
  ]);

  // Nothing saved until confirmation!
  assert.equal(
    (await post("health.listCycles", { kind: "peptide" }, sean)).body.items
      .length,
    0,
  );

  const confirmed = await post(
    "chat.decide",
    { id: turn2.body.preview.id, confirm: true },
    sean,
  );
  assert.equal(confirmed.status, 200);
  assert.deepEqual(confirmed.body, { committed: true });

  // Item defaultAmount stays 250 mcg (never overwritten by cycle dose), while cycle stores fixed 100 mcg.
  const itemsAfter = (await post("health.listItems", { kind: "peptide" }, sean))
    .body.items;
  assert.equal(itemsAfter[0].defaultAmount, 250);
  assert.equal(itemsAfter[0].unit, "mcg");

  const cyclesAfter = (
    await post("health.listCycles", { kind: "peptide" }, sean)
  ).body.items;
  assert.equal(cyclesAfter.length, 1);
  assert.equal(cyclesAfter[0].dose, 100);
  assert.equal(cyclesAfter[0].unit, "mcg");
  assert.deepEqual(cyclesAfter[0].window, { on: 14, off: 7 });
  assert.deepEqual(cyclesAfter[0].times, ["08:00"]);

  const todayWithMix1 = await post(
    "health.getToday",
    { kind: "peptide" },
    sean,
  );
  assert.equal(todayWithMix1.body.doses.length, 1);
  assert.equal(todayWithMix1.body.doses[0].occurrence.amount, 100);
  assert.equal(todayWithMix1.body.doses[0].occurrence.unit, "mcg");
  assert.equal(todayWithMix1.body.doses[0].drawUnits, 2);
  assert.equal(todayWithMix1.body.doses[0].drawMl, 0.02);

  // Subsequent mix at 5 mg in 2 ml (2.5 mg/ml): fixed 100 mcg mass recalculates Today to 4 U-100 units (0.04 ml)!
  const saveMix2 = await post(
    "health.saveMix",
    { item: "Selank", vialMg: 5, diluentMl: 2 },
    sean,
  );
  await post("chat.decide", { id: saveMix2.body.id, confirm: true }, sean);

  const todayWithMix2 = await post(
    "health.getToday",
    { kind: "peptide" },
    sean,
  );
  assert.equal(todayWithMix2.body.doses[0].occurrence.amount, 100);
  assert.equal(todayWithMix2.body.doses[0].mixLabel, "5 mg in 2 ml");
  assert.equal(todayWithMix2.body.doses[0].drawUnits, 4);
  assert.equal(todayWithMix2.body.doses[0].drawMl, 0.04);

  // Updating existing Selank cycle with two active mixes asks which mix to use, then reuses 08:00 without asking for time.
  const ambiguousPrompt = "set Selank to 1 week on, 1 week off, 2 units";
  const ambiguousTurn = await post(
    "chat.send",
    { message: ambiguousPrompt },
    sean,
  );
  assert.equal(ambiguousTurn.body.preview, undefined);
  assert.match(ambiguousTurn.body.text, /multiple active Selank mixes/i);
  assert.match(ambiguousTurn.body.text, /10 mg in 2 ml/);
  assert.match(ambiguousTurn.body.text, /5 mg in 2 ml/);

  const disambiguated = await post(
    "chat.send",
    {
      message: "5 mg in 2 ml",
      history: [
        { role: "user", text: ambiguousPrompt },
        { role: "assistant", text: ambiguousTurn.body.text },
      ],
    },
    sean,
  );
  assert.ok(disambiguated.body.preview);
  await post(
    "chat.decide",
    { id: disambiguated.body.preview.id, confirm: true },
    sean,
  );
  // Confirm no duplicate mix was inserted when disambiguating existing active mixes, and cycle updated to 50 mcg at 08:00.
  assert.equal(
    (await post("health.listMixes", { kind: "peptide" }, sean)).body.items
      .length,
    2,
  );
  const updatedCycle = (
    await post("health.listCycles", { kind: "peptide" }, sean)
  ).body.items[0];
  assert.equal(updatedCycle.dose, 50);
  assert.deepEqual(updatedCycle.times, ["08:00"]);
  assert.deepEqual(updatedCycle.window, { on: 7, off: 7 });

  // Seat isolation: Kelly does not see Sean's mixes and is asked for her own vial mix + time.
  const kellyTurn = await post(
    "chat.send",
    { message: "add Selank 2 weeks on, 1 week off, 2 units" },
    kelly,
  );
  assert.equal(kellyTurn.body.preview, undefined);
  assert.match(
    kellyTurn.body.text,
    /vial strength in mg and diluent volume in ml/i,
  );
  assert.match(kellyTurn.body.text, /what time to put it on Today/i);
});

test("new peptide + mix + cycle stages one atomic bundle, handles cancellation, rejects expired/depleted mixes, and revalidates mix before commit", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("saveCycle", {
        name: "Epitalon",
        item: "Epitalon",
        window: { on: 14, off: 7 },
        syringeUnits: 5,
      }),
      say(""),
      call("saveCycle", {
        name: "epitalon",
        item: "epitalon",
        times: ["21:00"],
        window: null,
      }),
      say(""),
      call("saveCycle", {
        name: "Epitalon",
        item: "Epitalon",
        window: { on: 14, off: 7 },
        syringeUnits: 5,
        mix: { vialMg: 10, diluentMl: 2 },
        times: ["21:00"],
      }),
      say(""),
      call("saveCycle", {
        name: "Semax",
        item: "Semax",
        window: { on: 10, off: 4 },
        syringeUnits: 4,
        mix: { vialMg: 5, diluentMl: 2 },
        times: ["09:00"],
      }),
      say(""),
    ],
  });

  const { credentials, post } = await bootHarness(t, model);
  const auth = (
    await post("identity.login", {
      username: "sean",
      password: credentials.sean,
    })
  ).headers;
  const tab2 = (
    await post("identity.login", {
      username: "sean",
      password: credentials.sean,
    })
  ).headers;

  // 1. Missing mix + missing time on brand-new peptide asks for vial strength, diluent volume, and Today time.
  const q1 = "add Epitalon 2 weeks on, 1 week off, 5 units";
  const r1 = await post("chat.send", { message: q1 }, auth);
  assert.equal(r1.body.preview, undefined);
  assert.match(r1.body.text, /vial strength in mg and diluent volume in ml/i);
  assert.match(r1.body.text, /what time to put it on Today/i);

  // 2. Follow-up "10 mg in 2 ml at 9 pm" stages item + mix + cycle together in ONE preview.
  const r2 = await post(
    "chat.send",
    {
      message: "10 mg in 2 ml at 9 pm",
      history: [
        { role: "user", text: q1 },
        { role: "assistant", text: r1.body.text },
      ],
    },
    auth,
  );
  assert.ok(r2.body.preview);
  assert.equal(r2.body.preview.title, "Add Epitalon");
  assert.deepEqual(r2.body.preview.changes, [
    {
      label: "Vial mix",
      before: "",
      after: "10 mg in 2 ml (5 mg/ml)",
    },
    {
      label: "Dose",
      before: "",
      after: "5 units on a U-100 syringe (0.05 ml) = 250 mcg",
    },
    {
      label: "Schedule",
      before: "",
      after: "Daily at 9:00 PM · 14 days on, 7 days off",
    },
  ]);

  // Cancelling discards the entire bundle without saving item, mix, or cycle.
  const cancelled = await post(
    "chat.decide",
    { id: r2.body.preview.id, confirm: false },
    auth,
  );
  assert.deepEqual(cancelled.body, { committed: false });
  assert.equal(
    (await post("health.listItems", { kind: "peptide" }, auth)).body.items
      .length,
    0,
  );
  assert.equal(
    (await post("health.listMixes", { kind: "peptide" }, auth)).body.items
      .length,
    0,
  );
  assert.equal(
    (await post("health.listCycles", { kind: "peptide" }, auth)).body.items
      .length,
    0,
  );

  // Confirming persists item, mix, cycle, and history atomically.
  const r3 = await post(
    "chat.send",
    {
      message:
        "add Epitalon 2 weeks on, 1 week off, 5 units with 10 mg in 2 ml at 9 pm",
    },
    auth,
  );
  assert.ok(r3.body.preview);
  const committed = await post(
    "chat.decide",
    { id: r3.body.preview.id, confirm: true },
    auth,
  );
  assert.equal(committed.status, 200);
  assert.equal(
    (await post("health.listItems", { kind: "peptide" }, auth)).body.items[0]
      .defaultAmount,
    250,
  );
  assert.equal(
    (await post("health.listMixes", { kind: "peptide" }, auth)).body.items
      .length,
    1,
  );
  assert.equal(
    (await post("health.listCycles", { kind: "peptide" }, auth)).body.items[0]
      .dose,
    250,
  );
  const historyKinds = (
    await post("health.listHistory", { kind: "peptide" }, auth)
  ).body.items.map((h: { kind: string }) => h.kind);
  assert.deepEqual(historyKinds.slice(0, 3).sort(), ["cycle", "item", "mix"]);

  // Atomic rollback: stage Semax bundle on tab1, concurrently create Semax item on tab2 -> tab1 commit fails 409 without leaking orphan mix/cycle!
  const semaxBundle = await post(
    "chat.send",
    {
      message:
        "add Semax 10 days on, 4 days off, 4 units with 5 mg in 2 ml at 9 am",
    },
    auth,
  );
  assert.ok(semaxBundle.body.preview);

  const competingItem = await post(
    "health.saveItem",
    { name: "Semax", defaultAmount: 200, unit: "mcg" },
    tab2,
  );
  await post("chat.decide", { id: competingItem.body.id, confirm: true }, tab2);

  const conflictRes = await post(
    "chat.decide",
    { id: semaxBundle.body.preview.id, confirm: true },
    auth,
  );
  assert.equal(conflictRes.status, 409);
  assert.equal(
    (await post("health.listMixes", { kind: "peptide" }, auth)).body.items
      .length,
    1, // Only Epitalon's mix exists; Semax's mix rolled back!
  );
  assert.equal(
    (await post("health.listCycles", { kind: "peptide" }, auth)).body.items
      .length,
    1,
  );

  // Expired mix is rejected during conversion; depleting a mix before confirmation invalidates the staged preview (409).
  const yesterday = calendar.addDays(calendar.localDate("America/Boise"), -1);
  const expiredMix = await post(
    "health.saveMix",
    { item: "Semax", vialMg: 5, diluentMl: 2, beyondUseOn: yesterday },
    auth,
  );
  await post("chat.decide", { id: expiredMix.body.id, confirm: true }, auth);

  const rejectedExpired = await post(
    "health.saveCycle",
    {
      name: "Semax",
      item: "Semax",
      times: ["08:00"],
      pattern: "daily",
      syringeUnits: 4,
    },
    auth,
  );
  assert.equal(rejectedExpired.status, 400);
  assert.match(rejectedExpired.body.message, /beyond-use date/);

  // Add a fresh 1 mg in 1 ml Semax mix, stage a cycle conversion against it, then deplete it before confirming!
  const freshMix = await post(
    "health.saveMix",
    { item: "Semax", vialMg: 1, diluentMl: 1 },
    auth,
  );
  await post("chat.decide", { id: freshMix.body.id, confirm: true }, auth);
  const semaxItem = (
    await post("health.listItems", { kind: "peptide" }, auth)
  ).body.items.find((row: { name: string }) => row.name === "Semax");
  const semaxFreshMix = (
    await post("health.listMixes", { kind: "peptide" }, auth)
  ).body.items.at(-1);

  const stagedAgainstFresh = await post(
    "health.saveCycle",
    {
      name: "Semax",
      item: "Semax",
      times: ["08:00"],
      pattern: "daily",
      syringeUnits: 10,
    },
    auth,
  );
  assert.equal(stagedAgainstFresh.status, 200);

  // Deplete the 1 mg vial on tab2 before confirming the staged cycle preview.
  await post(
    "health.logDose",
    {
      itemId: semaxItem.id,
      mixId: semaxFreshMix.id,
      amount: 1,
      unit: "mg",
    },
    tab2,
  );

  const staleMixCommit = await post(
    "chat.decide",
    { id: stagedAgainstFresh.body.id, confirm: true },
    auth,
  );
  assert.equal(staleMixCommit.status, 409);
  assert.equal(
    (
      await post("health.listCycles", { kind: "peptide" }, auth)
    ).body.items.some((c: { name: string }) => c.name === "Semax"),
    false,
  );
});
