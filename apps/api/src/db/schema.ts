import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  ChatTurnActivity,
  Cycle,
  DoseLog,
  HistoryEvent,
  Occurrence,
  Preferences,
  Preview,
  RegimenKind,
  RegimenUnit,
  ReplySource,
  Settings,
} from "@house/contract";

export const members = pgTable(
  "members",
  {
    seat: integer("seat").primaryKey(),
    password: text("password").notNull(),
  },
  (table) => [check("members_seat_check", sql`${table.seat} in (1, 2)`)],
);

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    sessionKey: text("session_key").notNull(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    expires: doublePrecision("expires").notNull(),
  },
  (table) => [
    uniqueIndex("sessions_session_key_idx").on(table.sessionKey),
    index("sessions_expires_idx").on(table.expires),
    check("sessions_seat_check", sql`${table.seat} in (1, 2)`),
  ],
);

export const memberSettings = pgTable(
  "member_settings",
  {
    seat: integer("seat")
      .primaryKey()
      .references(() => members.seat, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    timeZone: text("time_zone").notNull(),
    clock: text("clock").$type<Preferences["clock"]>().notNull(),
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    check("member_settings_revision_check", sql`${table.revision} >= 0`),
    check("member_settings_clock_check", sql`${table.clock} in ('12h', '24h')`),
  ],
);

export const healthItems = pgTable(
  "health_items",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    kind: text("kind").$type<RegimenKind>().notNull(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    defaultAmount: doublePrecision("default_amount").notNull(),
    unit: text("unit").$type<RegimenUnit>().notNull(),
    notes: text("notes").notNull().default(""),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    uniqueIndex("health_items_seat_kind_name_key_idx").on(
      table.seat,
      table.kind,
      table.nameKey,
    ),
    check(
      "health_items_kind_check",
      sql`${table.kind} in ('peptide', 'supplement')`,
    ),
    check("health_items_revision_check", sql`${table.revision} >= 0`),
  ],
);

export const healthMixes = pgTable(
  "health_mixes",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => healthItems.id, { onDelete: "cascade" }),
    vialMg: doublePrecision("vial_mg").notNull(),
    diluentMl: doublePrecision("diluent_ml").notNull(),
    mixedAt: text("mixed_at").notNull(),
    beyondUseOn: text("beyond_use_on"),
    depletedAt: text("depleted_at"),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("health_mixes_seat_item_idx").on(table.seat, table.itemId),
    check("health_mixes_revision_check", sql`${table.revision} >= 0`),
  ],
);

export const healthCycles = pgTable(
  "health_cycles",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    kind: text("kind").$type<RegimenKind>().notNull(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    itemId: text("item_id").references(() => healthItems.id, {
      onDelete: "set null",
    }),
    times: jsonb("times").$type<string[]>().notNull(),
    pattern: jsonb("pattern").$type<Cycle["pattern"]>().notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    windowOn: integer("window_on"),
    windowOff: integer("window_off"),
    dose: doublePrecision("dose"),
    unit: text("unit").$type<RegimenUnit>(),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    uniqueIndex("health_cycles_seat_kind_name_key_idx").on(
      table.seat,
      table.kind,
      table.nameKey,
    ),
    check(
      "health_cycles_kind_check",
      sql`${table.kind} in ('peptide', 'supplement')`,
    ),
    check("health_cycles_revision_check", sql`${table.revision} >= 0`),
  ],
);

export const healthOccurrences = pgTable(
  "health_occurrences",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    kind: text("kind").$type<RegimenKind>().notNull(),
    cycleName: text("cycle_name").notNull(),
    itemId: text("item_id").references(() => healthItems.id, {
      onDelete: "set null",
    }),
    dueOn: text("due_on").notNull(),
    time: text("time").notNull(),
    amount: doublePrecision("amount"),
    unit: text("unit").$type<RegimenUnit>(),
    status: text("status").$type<Occurrence["status"]>().notNull(),
  },
  (table) => [
    uniqueIndex("health_occurrences_unique_slot_idx").on(
      table.seat,
      table.kind,
      table.cycleName,
      table.dueOn,
      table.time,
    ),
    index("health_occurrences_seat_kind_due_idx").on(
      table.seat,
      table.kind,
      table.dueOn,
    ),
    check(
      "health_occurrences_kind_check",
      sql`${table.kind} in ('peptide', 'supplement')`,
    ),
  ],
);

export const healthDoseLogs = pgTable(
  "health_dose_logs",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    kind: text("kind").$type<RegimenKind>().notNull(),
    itemId: text("item_id")
      .notNull()
      .references(() => healthItems.id, { onDelete: "cascade" }),
    mixId: text("mix_id").references(() => healthMixes.id, {
      onDelete: "set null",
    }),
    cycleName: text("cycle_name"),
    occurrenceId: text("occurrence_id").references(() => healthOccurrences.id, {
      onDelete: "set null",
    }),
    status: text("status").$type<DoseLog["status"]>().notNull(),
    amount: doublePrecision("amount"),
    unit: text("unit").$type<RegimenUnit>(),
    loggedAt: text("logged_at").notNull(),
    note: text("note").notNull().default(""),
    correctsLogId: text("corrects_log_id"),
    voidedAt: text("voided_at"),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("health_dose_logs_seat_kind_seq_idx").on(
      table.seat,
      table.kind,
      table.seq,
    ),
    index("health_dose_logs_mix_idx").on(table.mixId),
    check(
      "health_dose_logs_kind_check",
      sql`${table.kind} in ('peptide', 'supplement')`,
    ),
  ],
);

export const healthHistory = pgTable(
  "health_history",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    regimen: text("regimen").$type<RegimenKind>().notNull(),
    kind: text("kind").$type<HistoryEvent["kind"]>().notNull(),
    at: text("at").notNull(),
    summary: text("summary").notNull(),
    itemId: text("item_id").references(() => healthItems.id, {
      onDelete: "set null",
    }),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("health_history_seat_regimen_seq_idx").on(
      table.seat,
      table.regimen,
      table.seq,
    ),
    check(
      "health_history_regimen_check",
      sql`${table.regimen} in ('peptide', 'supplement')`,
    ),
  ],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_idx").on(table.endpoint),
    index("push_subscriptions_seat_idx").on(table.seat),
    check("push_subscriptions_seat_check", sql`${table.seat} in (1, 2)`),
  ],
);

export const checkinSends = pgTable(
  "checkin_sends",
  {
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    localDate: text("local_date").notNull(),
    slot: text("slot").$type<"morning" | "evening">().notNull(),
    sentAt: text("sent_at").notNull(),
  },
  (table) => [
    uniqueIndex("checkin_sends_seat_date_slot_idx").on(
      table.seat,
      table.localDate,
      table.slot,
    ),
    check("checkin_sends_seat_check", sql`${table.seat} in (1, 2)`),
    check(
      "checkin_sends_slot_check",
      sql`${table.slot} in ('morning', 'evening')`,
    ),
  ],
);

export const chatConversations = pgTable(
  "chat_conversations",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    title: text("title").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("chat_conversations_seat_seq_idx").on(table.seat, table.seq),
    check("chat_conversations_seat_check", sql`${table.seat} in (1, 2)`),
  ],
);

export const chatTurns = pgTable(
  "chat_turns",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id, { onDelete: "cascade" }),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    question: text("question").notNull(),
    text: text("text").notNull(),
    preview: jsonb("preview").$type<Preview>(),
    settings: jsonb("settings").$type<Settings>(),
    sources: jsonb("sources").$type<ReplySource[]>(),
    activity: jsonb("activity").$type<ChatTurnActivity>(),
    outcome: text("outcome"),
    createdAt: text("created_at").notNull(),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("chat_turns_conversation_seq_idx").on(
      table.conversationId,
      table.seq,
    ),
    index("chat_turns_seat_preview_idx").on(table.seat),
    check("chat_turns_seat_check", sql`${table.seat} in (1, 2)`),
  ],
);
