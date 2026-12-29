import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import type { MockLanguageModelV4 } from "ai/test";
import { mockChatModel } from "./helpers/chat-model";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { createUlid } from "@house/contract";
import { createApp } from "../src/app";
import { type TestDatabaseFixture, withTestStore } from "./helpers/fixtures";
import type { TestContext } from "./helpers/postgres";

function toolCall(
  toolName: string,
  args: object,
): LanguageModelV4GenerateResult {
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
      cacheControl: res.headers.get("cache-control"),
      headers: {
        cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
        "x-session-key": body.sessionKey ?? "",
      },
    };
  };

  return { baseUrl, store, credentials, post };
}

test("HTTP guard enforces Cache-Control, JSON content-type, Origin, and X-Session-Key except on identity.me", async (t) => {
  const { baseUrl, credentials, post } = await bootHarness(t);

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("cache-control"), "no-store");

  const nonJson = await fetch(`${baseUrl}/api/v1/identity.setupStatus`, {
    method: "POST",
    headers: {
      "content-type": "text/plain",
      origin: "http://localhost:5173",
    },
    body: "{}",
  });
  assert.equal(nonJson.status, 403);
  assert.equal(nonJson.headers.get("cache-control"), "no-store");

  const missingOrigin = await fetch(`${baseUrl}/api/v1/identity.setupStatus`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  assert.equal(missingOrigin.status, 403);

  const login = await post("identity.login", {
    username: "sean",
    password: credentials.sean,
  });
  assert.equal(login.status, 200);
  assert.equal(login.cacheControl, "no-store");

  // identity.me requires only the valid household cookie, returning sessionKey to hydrate a tab.
  const meWithCookieOnly = await post(
    "identity.me",
    {},
    { cookie: login.headers.cookie },
  );
  assert.equal(meWithCookieOnly.status, 200);
  assert.equal(
    meWithCookieOnly.body.sessionKey,
    login.headers["x-session-key"],
  );

  // Every other authenticated route rejects missing or mismatched X-Session-Key.
  const missingKey = await post(
    "settings.get",
    {},
    { cookie: login.headers.cookie },
  );
  assert.equal(missingKey.status, 401);

  const wrongKey = await post(
    "settings.get",
    {},
    {
      cookie: login.headers.cookie,
      "x-session-key": createUlid(),
    },
  );
  assert.equal(wrongKey.status, 401);
});

test("domain validation errors preserve status codes and user-facing messages", async (t) => {
  const { credentials, post } = await bootHarness(t);
  const auth = (
    await post("identity.login", {
      username: "sean",
      password: credentials.sean,
    })
  ).headers;

  const noOp = await post("settings.updatePreferences", { clock: "12h" }, auth);
  assert.equal(noOp.status, 400);
  assert.match(noOp.body.message, /matches your current settings/);

  const missingTimes = await post(
    "health.saveCycle",
    { name: "Morning" },
    auth,
  );
  assert.equal(missingTimes.status, 400);
  assert.match(missingTimes.body.message, /need a time for a new schedule/);

  const missingCycleItem = await post(
    "health.saveCycle",
    { name: "Morning", times: ["08:00"], item: "Unsaved Peptide" },
    auth,
  );
  assert.equal(missingCycleItem.status, 400);
  assert.match(missingCycleItem.body.message, /amount and unit/);

  const missingPeriodicity = await post(
    "health.saveCycle",
    { name: "Morning", times: ["08:00"] },
    auth,
  );
  assert.equal(missingPeriodicity.status, 400);
  assert.match(missingPeriodicity.body.message, /how often this should repeat/);

  const missingEndCycle = await post(
    "health.endCycle",
    { name: "Unknown" },
    auth,
  );
  assert.equal(missingEndCycle.status, 400);
  assert.match(missingEndCycle.body.message, /couldn’t find that schedule/);

  const missingMixItem = await post(
    "health.saveMix",
    { item: "Unsaved Peptide", vialMg: 10, diluentMl: 2 },
    auth,
  );
  assert.equal(missingMixItem.status, 400);
  assert.match(missingMixItem.body.message, /Save that peptide item first/);

  const missingDoseItem = await post(
    "health.logDose",
    { itemId: createUlid(), amount: 250, unit: "mcg" },
    auth,
  );
  assert.equal(missingDoseItem.status, 400);
  assert.match(missingDoseItem.body.message, /peptide item was not found/);

  const missingSkip = await post(
    "health.skipDose",
    { occurrenceId: createUlid() },
    auth,
  );
  assert.equal(missingSkip.status, 400);
  assert.match(missingSkip.body.message, /scheduled dose was not found/);

  const missingLog = await post(
    "health.correctLog",
    { logId: createUlid(), void: true },
    auth,
  );
  assert.equal(missingLog.status, 400);
  assert.match(missingLog.body.message, /log was not found/);
});

test("domain-scoped concurrency: dose logs do not clobber open settings previews, while concurrent same-domain writes reject stale confirmations", async (t) => {
  const { credentials, post } = await bootHarness(t);
  const tab1 = (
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

  const itemPreview = await post(
    "health.saveItem",
    { name: "BPC-157", defaultAmount: 500, unit: "mcg" },
    tab1,
  );
  assert.equal(itemPreview.status, 200);
  assert.equal(
    (
      await post(
        "chat.decide",
        { id: itemPreview.body.id, confirm: true },
        tab1,
      )
    ).status,
    200,
  );
  const savedItem = (await post("health.listItems", { kind: "peptide" }, tab1))
    .body.items[0];

  const mixPreview = await post(
    "health.saveMix",
    { item: "BPC-157", vialMg: 5, diluentMl: 2 },
    tab1,
  );
  assert.equal(mixPreview.status, 200);
  await post("chat.decide", { id: mixPreview.body.id, confirm: true }, tab1);
  const savedMix = (await post("health.listMixes", { kind: "peptide" }, tab1))
    .body.items[0];

  // Stage a preferences edit on tab1, then log a dose in health: settings preview stays valid!
  const prefsDraft = await post(
    "settings.updatePreferences",
    { clock: "24h" },
    tab1,
  );
  assert.equal(prefsDraft.status, 200);

  const logged = await post(
    "health.logDose",
    {
      itemId: savedItem.id,
      mixId: savedMix.id,
      amount: 500,
      unit: "mcg",
      note: "Morning ad-hoc dose",
    },
    tab1,
  );
  assert.equal(logged.status, 200);
  assert.equal(logged.body.mixes[0].remainingMg, 4.5);

  const confirmedPrefs = await post(
    "chat.decide",
    { id: prefsDraft.body.id, confirm: true },
    tab1,
  );
  assert.equal(confirmedPrefs.status, 200);
  assert.equal(
    (await post("settings.get", {}, tab1)).body.preferences.clock,
    "24h",
  );

  // Now stage competing settings previews on tab1 and tab2: second commit fails with 409 CONFLICT.
  const draftA = await post(
    "settings.updatePreferences",
    { displayName: "Sean Tab 1" },
    tab1,
  );
  const draftB = await post(
    "settings.updatePreferences",
    { displayName: "Sean Tab 2" },
    tab2,
  );
  assert.equal(
    (await post("chat.decide", { id: draftA.body.id, confirm: true }, tab1))
      .status,
    200,
  );
  const staleRejected = await post(
    "chat.decide",
    { id: draftB.body.id, confirm: true },
    tab2,
  );
  assert.equal(staleRejected.status, 409);
  assert.match(staleRejected.body.message, /settings changed/i);

  // Logged dose remains intact.
  const logs = (await post("health.listLogs", { kind: "peptide" }, tab1)).body
    .items;
  assert.equal(logs.length, 1);
  assert.equal(logs[0].note, "Morning ad-hoc dose");
  assert.equal(logs[0].amount, 500);
});

test("previews enforce single-use replacement, cancellation, 5-minute TTL expiry, and per-session isolation", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);

  const { credentials, post } = await bootHarness(t);
  const tab1 = (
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

  // Replacing a preview on tab1 invalidates the older preview ID.
  const first = await post(
    "settings.updatePreferences",
    { clock: "24h" },
    tab1,
  );
  const replacement = await post(
    "settings.updatePreferences",
    { timeZone: "America/Denver" },
    tab1,
  );
  assert.equal(
    (await post("chat.decide", { id: first.body.id, confirm: true }, tab1))
      .status,
    409,
  );
  // tab2 cannot confirm tab1's live preview.
  assert.equal(
    (
      await post(
        "chat.decide",
        { id: replacement.body.id, confirm: true },
        tab2,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await post(
        "chat.decide",
        { id: replacement.body.id, confirm: true },
        tab1,
      )
    ).status,
    200,
  );

  // Cancelling a preview clears it without mutating settings, and prevents replay.
  const cancelledDraft = await post(
    "settings.updatePreferences",
    { displayName: "Never Saved" },
    tab1,
  );
  const cancelled = await post(
    "chat.decide",
    { id: cancelledDraft.body.id, confirm: false },
    tab1,
  );
  assert.equal(cancelled.status, 200);
  assert.deepEqual(cancelled.body, { committed: false });
  assert.equal(
    (await post("settings.get", {}, tab1)).body.preferences.displayName,
    "Sean Hellebusch",
  );
  assert.equal(
    (
      await post(
        "chat.decide",
        { id: cancelledDraft.body.id, confirm: true },
        tab1,
      )
    ).status,
    409,
  );

  // Advancing past 5 minutes expires the preview while keeping the 24h session alive.
  const expiringDraft = await post(
    "settings.updatePreferences",
    { clock: "24h" },
    tab1,
  );
  now += 5 * 60_000 + 1;
  const expired = await post(
    "chat.decide",
    { id: expiringDraft.body.id, confirm: true },
    tab1,
  );
  assert.equal(expired.status, 409);
  assert.match(expired.body.message, /expired or was replaced/i);
  assert.equal(
    (await post("settings.get", {}, tab1)).body.preferences.clock,
    "12h",
  );

  // Re-logging in with tab1's cookie rotates and invalidates tab1's old cookie, leaving tab2 valid.
  const rotated = await post(
    "identity.login",
    { username: "kelly", password: credentials.kelly },
    { cookie: tab1.cookie },
  );
  assert.equal(rotated.status, 200);
  assert.equal((await post("settings.get", {}, tab1)).status, 401);
  assert.equal((await post("settings.get", {}, tab2)).status, 200);
});

test("skipDose, correctLog void/replace, mix depletion, and SQL history cursor pagination work end to end", async (t) => {
  const { credentials, post } = await bootHarness(t);
  const auth = (
    await post("identity.login", {
      username: "sean",
      password: credentials.sean,
    })
  ).headers;

  const itemRes = await post(
    "health.saveItem",
    { name: "Evening Peptide", defaultAmount: 500, unit: "mcg" },
    auth,
  );
  await post("chat.decide", { id: itemRes.body.id, confirm: true }, auth);

  // 1 mg vial with two 500 mcg doses -> depletes when 1.0 mg is consumed.
  const mixRes = await post(
    "health.saveMix",
    { item: "Evening Peptide", vialMg: 1, diluentMl: 1 },
    auth,
  );
  await post("chat.decide", { id: mixRes.body.id, confirm: true }, auth);

  const cycleRes = await post(
    "health.saveCycle",
    {
      name: "Evening",
      times: ["19:00"],
      pattern: "daily",
      item: "Evening Peptide",
      dose: 500,
      unit: "mcg",
    },
    auth,
  );
  await post("chat.decide", { id: cycleRes.body.id, confirm: true }, auth);

  const todayInitial = await post("health.getToday", { kind: "peptide" }, auth);
  assert.equal(todayInitial.status, 200);
  assert.equal(todayInitial.body.doses.length, 1);
  const dueOccurrence = todayInitial.body.doses[0].occurrence;
  assert.equal(dueOccurrence.status, "due");

  // Skip the scheduled dose, then void that skip log so the occurrence returns to "due".
  const afterSkip = await post(
    "health.skipDose",
    { occurrenceId: dueOccurrence.id, reason: "Traveling" },
    auth,
  );
  assert.equal(afterSkip.status, 200);
  assert.equal(afterSkip.body.doses[0].occurrence.status, "skipped");

  const logsAfterSkip = (
    await post("health.listLogs", { kind: "peptide" }, auth)
  ).body.items;
  const skipLog = logsAfterSkip.at(-1);
  const voidedHistory = await post(
    "health.correctLog",
    { logId: skipLog.id, void: true },
    auth,
  );
  assert.equal(voidedHistory.status, 200);
  assert.equal(voidedHistory.body.items[0].kind, "voided");

  const reopened = await post("health.getToday", { kind: "peptide" }, auth);
  assert.equal(reopened.body.doses[0].occurrence.status, "due");

  // Log the scheduled 500 mcg dose, then correct it to 250 mcg.
  const logged = await post(
    "health.logDose",
    {
      itemId: dueOccurrence.itemId,
      occurrenceId: dueOccurrence.id,
      mixId: reopened.body.doses[0].mixId,
    },
    auth,
  );
  assert.equal(logged.status, 200);
  assert.equal(logged.body.doses[0].occurrence.status, "done");
  assert.equal(logged.body.mixes.length, 1);
  assert.equal(logged.body.mixes[0].remainingMg, 0.5);

  const takenLog = (
    await post("health.listLogs", { kind: "peptide" }, auth)
  ).body.items.find(
    (row: { voidedAt: string | null; status: string }) =>
      row.status === "taken" && !row.voidedAt,
  );
  const corrected = await post(
    "health.correctLog",
    { logId: takenLog.id, amount: 250, unit: "mcg" },
    auth,
  );
  assert.equal(corrected.status, 200);
  assert.equal(corrected.body.items[0].kind, "corrected");

  // Log a second ad-hoc 750 mcg dose to reach 1.0 mg used and deplete the active vial.
  const depleted = await post(
    "health.logDose",
    {
      itemId: dueOccurrence.itemId,
      mixId: reopened.body.doses[0].mixId,
      amount: 750,
      unit: "mcg",
    },
    auth,
  );
  assert.equal(depleted.status, 200);
  assert.equal(depleted.body.mixes.length, 0);

  // Verify SQL cursor pagination over history returns non-overlapping pages in reverse chronological order.
  const page1 = await post(
    "health.listHistory",
    { kind: "peptide", limit: 2 },
    auth,
  );
  assert.equal(page1.status, 200);
  assert.equal(page1.body.items.length, 2);
  assert.ok(page1.body.nextCursor);

  const page2 = await post(
    "health.listHistory",
    { kind: "peptide", limit: 2, cursor: page1.body.nextCursor },
    auth,
  );
  assert.equal(page2.status, 200);
  assert.equal(page2.body.items.length, 2);
  assert.notEqual(page1.body.items[0].id, page2.body.items[0].id);
});

test("direct oRPC mutations and chat tool staging produce identical previews, history, and domain error text", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      toolCall("saveItem", {
        name: "Recovery Peptide",
        defaultAmount: 250,
        unit: "mcg",
        notes: "SubQ",
      }),
      say(""),
      toolCall("saveCycle", {
        name: "Recovery",
        times: ["07:30"],
        pattern: { every: 2 },
        start: "2027-02-01",
        item: "Recovery Peptide",
        dose: 250,
        unit: "mcg",
      }),
      say(""),
      toolCall("endCycle", { name: "Nonexistent" }),
      say(""),
      toolCall("endCycle", { name: "Recovery" }),
      say(""),
    ],
  });

  const { credentials, post } = await bootHarness(t, model);
  const directSeat = (
    await post("identity.login", {
      username: "sean",
      password: credentials.sean,
    })
  ).headers;
  const chatSeat = (
    await post("identity.login", {
      username: "kelly",
      password: credentials.kelly,
    })
  ).headers;

  // 1. saveItem parity
  const directItem = await post(
    "health.saveItem",
    {
      name: "Recovery Peptide",
      defaultAmount: 250,
      unit: "mcg",
      notes: "SubQ",
    },
    directSeat,
  );
  const chatItem = await post(
    "chat.send",
    { message: "Save peptide Recovery Peptide 250 mcg SubQ" },
    chatSeat,
  );
  assert.equal(directItem.body.title, chatItem.body.preview.title);
  assert.deepEqual(directItem.body.changes, chatItem.body.preview.changes);
  await post(
    "chat.decide",
    { id: directItem.body.id, confirm: true },
    directSeat,
  );
  await post(
    "chat.decide",
    { id: chatItem.body.preview.id, confirm: true },
    chatSeat,
  );

  // 2. saveCycle parity
  const directCycle = await post(
    "health.saveCycle",
    {
      name: "Recovery",
      times: ["07:30"],
      pattern: { every: 2 },
      start: "2027-02-01",
      item: "Recovery Peptide",
      dose: 250,
      unit: "mcg",
    },
    directSeat,
  );
  const chatCycle = await post(
    "chat.send",
    {
      message:
        "Schedule Recovery every 2 days at 07:30 starting 2027-02-01 for Recovery Peptide 250 mcg",
    },
    chatSeat,
  );
  assert.equal(directCycle.body.title, chatCycle.body.preview.title);
  assert.deepEqual(directCycle.body.changes, chatCycle.body.preview.changes);
  await post(
    "chat.decide",
    { id: directCycle.body.id, confirm: true },
    directSeat,
  );
  await post(
    "chat.decide",
    { id: chatCycle.body.preview.id, confirm: true },
    chatSeat,
  );

  // 3. Domain BAD_REQUEST surfaced cleanly as chat reply text with no staged preview
  const chatMissingEnd = await post(
    "chat.send",
    { message: "End schedule Nonexistent" },
    chatSeat,
  );
  assert.equal(chatMissingEnd.status, 200);
  assert.equal(chatMissingEnd.body.preview, undefined);
  assert.match(chatMissingEnd.body.text, /couldn’t find that schedule/);

  // 4. endCycle parity and recorded history kinds
  const directEnd = await post(
    "health.endCycle",
    { name: "Recovery" },
    directSeat,
  );
  const chatEnd = await post(
    "chat.send",
    { message: "End schedule Recovery" },
    chatSeat,
  );
  assert.equal(directEnd.body.title, chatEnd.body.preview.title);
  assert.deepEqual(directEnd.body.changes, chatEnd.body.preview.changes);

  await post(
    "chat.decide",
    { id: directEnd.body.id, confirm: true },
    directSeat,
  );
  await post(
    "chat.decide",
    { id: chatEnd.body.preview.id, confirm: true },
    chatSeat,
  );

  const directCycles = await post(
    "health.listCycles",
    { kind: "peptide" },
    directSeat,
  );
  const chatCycles = await post(
    "health.listCycles",
    { kind: "peptide" },
    chatSeat,
  );
  assert.deepEqual(directCycles.body.items, chatCycles.body.items);

  const directHistory = await post(
    "health.listHistory",
    { kind: "peptide" },
    directSeat,
  );
  const chatHistory = await post(
    "health.listHistory",
    { kind: "peptide" },
    chatSeat,
  );
  assert.deepEqual(
    directHistory.body.items.map((h: { kind: string; summary: string }) => ({
      kind: h.kind,
      summary: h.summary,
    })),
    chatHistory.body.items.map((h: { kind: string; summary: string }) => ({
      kind: h.kind,
      summary: h.summary,
    })),
  );
});
