import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { createApp } from "../src/app";
import { CheckinScheduleDomainService } from "../src/domains/settings/domain/services/checkin-schedule.service";
import { CheckinSendEntity } from "../src/domains/settings/domain/entities/checkin-send.entity";
import { PushSubscriptionEntity } from "../src/domains/settings/domain/entities/push-subscription.entity";
import { DrizzleCheckinSendAdapter } from "../src/domains/settings/infra/adapters/drizzle-checkin-send.adapter";
import { DrizzlePushSubscriptionAdapter } from "../src/domains/settings/infra/adapters/drizzle-push-subscription.adapter";
import { DrizzleDatabase } from "../src/modules/database/database.module";
import { createUlid } from "../src/shared/ddd/ulid";
import { withTestStore } from "./helpers/fixtures";
import { PushCheckinService } from "../src/domains/settings/application/services/push-checkin.service";
import { PushSenderPort } from "../src/domains/settings/domain/ports/push-sender.port";
import { DrizzleMemberSettingsAdapter } from "../src/domains/settings/infra/adapters/drizzle-member-settings.adapter";

const endpoint = "https://fcm.googleapis.com/fcm/send/test";
const keys = { p256dh: "A".repeat(87), auth: "A".repeat(22) };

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

test("CheckinScheduleDomainService marks morning and evening slots in the member time zone", () => {
  const schedule = new CheckinScheduleDomainService();
  const morning = new Date("2026-12-28T16:00:00.000Z"); // 09:00 America/Boise
  const evening = new Date("2026-12-29T02:00:00.000Z"); // 19:00 America/Boise
  const before = new Date("2026-12-28T15:59:00.000Z"); // 08:59 America/Boise
  assert.equal(schedule.localTime("America/Boise", morning), "09:00");
  assert.deepEqual(schedule.dueSlots("America/Boise", before), []);
  assert.deepEqual(schedule.dueSlots("America/Boise", morning), ["morning"]);
  assert.deepEqual(schedule.dueSlots("America/Boise", evening), ["evening"]);
  assert.deepEqual(
    schedule.dueSlots("America/Boise", new Date("2026-12-29T03:00Z")),
    [],
  );
  assert.deepEqual(
    schedule.dueSlots("America/Boise", new Date("2026-07-01T15:00Z")),
    ["morning"],
  );
});

test("push subscriptions persist per seat and check-in sends are unique per slot", async (t) => {
  const store = await withTestStore(t);
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(randomUUID()),
    kelly: await hasher.hash(randomUUID()),
  });
  const db = new DrizzleDatabase(store.connection.db);
  const subscriptions = new DrizzlePushSubscriptionAdapter(db);
  const sends = new DrizzleCheckinSendAdapter(db);
  const entity = PushSubscriptionEntity.create({
    id: createUlid(),
    seat: 1,
    endpoint,
    ...keys,
    createdAt: "2026-12-28T16:00:00.000Z",
  });
  await subscriptions.save(entity);
  const listed = await subscriptions.findMany({ where: { seat: 1 } });
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.endpoint, entity.endpoint);

  const first = await sends.save(
    CheckinSendEntity.create({
      seat: 1,
      localDate: "2026-12-28",
      slot: "morning",
      sentAt: "2026-12-28T16:00:00.000Z",
    }),
  );
  const second = await sends.save(
    CheckinSendEntity.create({
      seat: 1,
      localDate: "2026-12-28",
      slot: "morning",
      sentAt: "2026-12-28T16:01:00.000Z",
    }),
  );
  assert.equal(first, true);
  assert.equal(second, false);
  let now = new Date("2026-12-29T16:00Z");
  const sent: string[] = [];
  const service = new PushCheckinService(
    new DrizzleMemberSettingsAdapter(db),
    subscriptions,
    sends,
    {
      publicKey: () => null,
      isConfigured: () => true,
      send: async (_, payload) => {
        sent.push(payload.url);
        return sent.length === 2 ? "gone" : "sent";
      },
    },
    { now: () => now },
    new CheckinScheduleDomainService(),
  );
  await Promise.all([service.sendDueCheckins(), service.sendDueCheckins()]);
  assert.deepEqual(sent, ["/today"]);
  now = new Date("2026-12-30T02:00Z");
  await service.sendDueCheckins();
  assert.deepEqual(sent, ["/today", "/today"]);
  assert.equal((await subscriptions.findMany()).length, 0);
});

test("push subscription routes require a session and reject extra fields", async (t) => {
  const store = await withTestStore(t);
  const sean = `sean-${randomUUID()}-secret`;
  const kelly = `kelly-${randomUUID()}-secret`;
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
  });
  const app = await createApp(store);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const post = request(await app.getUrl());

  assert.equal((await post("settings.getPushPublicKey")).status, 401);

  const login = await post("identity.login", {
    username: "sean",
    password: sean,
  });
  assert.equal(login.status, 200);
  const key = await post("settings.getPushPublicKey", {}, login.headers);
  assert.equal(key.status, 200);
  assert.equal(
    typeof key.body.publicKey === "string" || key.body.publicKey === null,
    true,
  );

  const saved = await post(
    "settings.savePushSubscription",
    {
      endpoint,
      keys,
    },
    login.headers,
  );
  assert.equal(saved.status, 200);
  const other = (
    await post("identity.login", { username: "kelly", password: kelly })
  ).headers;
  const sender = app.get(PushSenderPort);
  t.mock.method(sender, "isConfigured", () => true);
  const mockSend: PushSenderPort["send"] = async () => "sent";
  const send = t.mock.method(sender, "send", mockSend);
  const action = "settings.sendTestNotification";
  assert.equal((await post(action, { endpoint })).status, 401);
  assert.equal(
    (await post(action, { endpoint, seat: 1 }, login.headers)).status,
    400,
  );
  assert.equal(
    (await post(action, { endpoint }, other)).body.status,
    "expired",
  );
  assert.equal(send.mock.callCount(), 0);
  assert.equal(
    (await post(action, { endpoint }, login.headers)).body.status,
    "accepted",
  );
  assert.equal(send.mock.callCount(), 1);
  assert.equal(send.mock.calls[0].arguments[0].endpoint, endpoint);
  assert.equal(send.mock.calls[0].arguments[1].url, "/today");
  assert.equal(
    (await post("settings.savePushSubscription", { endpoint, keys }, other))
      .status,
    400,
  );
  await post("settings.deletePushSubscription", { endpoint }, other);
  assert.equal(
    (await post("settings.getPushPublicKey", { endpoint }, login.headers)).body
      .subscribed,
    true,
  );
  assert.equal(
    (
      await post(
        "settings.savePushSubscription",
        { endpoint: "https://example.org", keys },
        login.headers,
      )
    ).status,
    400,
  );

  const extra = await post(
    "settings.savePushSubscription",
    {
      endpoint,
      keys,
      seat: 2,
    },
    login.headers,
  );
  assert.equal(extra.status, 400);

  const removed = await post(
    "settings.deletePushSubscription",
    { endpoint },
    login.headers,
  );
  assert.equal(removed.status, 200);
  assert.equal(
    (await post("settings.getPushPublicKey", { endpoint }, login.headers)).body
      .subscribed,
    false,
  );
});
