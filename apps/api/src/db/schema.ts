import { sql } from "drizzle-orm";
import {
  boolean,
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
  ChatImage,
  ChatTurnActivity,
  Cycle,
  DoseLog,
  HistoryEvent,
  Occurrence,
  Preferences,
  Preview,
  RecipeCard,
  RegimenKind,
  RegimenUnit,
  ReplySource,
  Settings,
  WeeklyRecap,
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
    images: jsonb("images").$type<ChatImage[]>(),
    text: text("text").notNull(),
    preview: jsonb("preview").$type<Preview>(),
    settings: jsonb("settings").$type<Settings>(),
    recipes: jsonb("recipes").$type<RecipeCard[]>(),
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

export const workoutPreferences = pgTable("workout_preferences", {
  seat: integer("seat")
    .primaryKey()
    .references(() => members.seat, { onDelete: "cascade" }),
  defaultRestSeconds: integer("default_rest_seconds").notNull().default(90),
  revision: integer("revision").notNull().default(0),
});

export const workoutExercises = pgTable(
  "workout_exercises",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    notes: text("notes").notNull().default(""),
    defaultSets: integer("default_sets"),
    defaultReps: integer("default_reps"),
    defaultHoldSeconds: integer("default_hold_seconds"),
    defaultLoad: doublePrecision("default_load"),
    loadUnit: text("load_unit"),
    restSeconds: integer("rest_seconds"),
    effortKind: text("effort_kind").notNull().default("reps"),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [uniqueIndex("workout_exercises_name_key_idx").on(table.nameKey)],
);

export const workoutRoutines = pgTable(
  "workout_routines",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    daysPerWeek: integer("days_per_week").notNull(),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    uniqueIndex("workout_routines_seat_name_key_idx").on(
      table.seat,
      table.nameKey,
    ),
  ],
);

export const workoutRoutineGroups = pgTable(
  "workout_routine_groups",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    routineId: text("routine_id")
      .notNull()
      .references(() => workoutRoutines.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    kind: text("kind").notNull(),
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    uniqueIndex("workout_routine_groups_routine_sort_idx").on(
      table.routineId,
      table.sortOrder,
    ),
  ],
);

export const workoutRoutineExercises = pgTable(
  "workout_routine_exercises",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    routineId: text("routine_id")
      .notNull()
      .references(() => workoutRoutines.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => workoutRoutineGroups.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => workoutExercises.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").notNull(),
    plannedWarmupSets: integer("planned_warmup_sets").notNull().default(0),
    plannedSets: integer("planned_sets").notNull(),
    plannedReps: integer("planned_reps"),
    plannedHoldSeconds: integer("planned_hold_seconds"),
    plannedLoad: doublePrecision("planned_load"),
    loadUnit: text("load_unit").notNull(),
    effortKind: text("effort_kind").notNull().default("reps"),
    untilFailure: boolean("until_failure").notNull().default(false),
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    uniqueIndex("workout_routine_exercises_group_exercise_idx").on(
      table.groupId,
      table.exerciseId,
    ),
    uniqueIndex("workout_routine_exercises_group_sort_idx").on(
      table.groupId,
      table.sortOrder,
    ),
  ],
);

export const workoutSessions = pgTable(
  "workout_sessions",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    routineId: text("routine_id")
      .notNull()
      .references(() => workoutRoutines.id, { onDelete: "restrict" }),
    routineName: text("routine_name").notNull(),
    performedOn: text("performed_on").notNull(),
    status: text("status").notNull(),
    startedAt: text("started_at"),
    finalizedAt: text("finalized_at"),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("workout_sessions_seat_performed_idx").on(
      table.seat,
      table.performedOn,
    ),
  ],
);

export const workoutSessionGroups = pgTable(
  "workout_session_groups",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => workoutSessions.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    kind: text("kind").notNull(),
    source: text("source").notNull(),
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    uniqueIndex("workout_session_groups_session_sort_idx").on(
      table.sessionId,
      table.sortOrder,
    ),
  ],
);

export const workoutSessionExercises = pgTable(
  "workout_session_exercises",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => workoutSessions.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => workoutSessionGroups.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => workoutExercises.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").notNull(),
    plannedWarmupSets: integer("planned_warmup_sets").notNull().default(0),
    plannedSets: integer("planned_sets").notNull(),
    plannedReps: integer("planned_reps"),
    plannedHoldSeconds: integer("planned_hold_seconds"),
    plannedLoad: doublePrecision("planned_load"),
    loadUnit: text("load_unit").notNull(),
    restSeconds: integer("rest_seconds"),
    effortKind: text("effort_kind").notNull().default("reps"),
    untilFailure: boolean("until_failure").notNull().default(false),
    source: text("source").notNull(),
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    uniqueIndex("workout_session_exercises_group_exercise_idx").on(
      table.groupId,
      table.exerciseId,
    ),
    uniqueIndex("workout_session_exercises_group_sort_idx").on(
      table.groupId,
      table.sortOrder,
    ),
  ],
);

export const workoutSetLogs = pgTable(
  "workout_set_logs",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => workoutSessions.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => workoutSessionGroups.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => workoutExercises.id, { onDelete: "restrict" }),
    setIndex: integer("set_index").notNull(),
    setKind: text("set_kind").notNull(),
    reps: integer("reps"),
    holdSeconds: integer("hold_seconds"),
    load: doublePrecision("load").notNull(),
    loadUnit: text("load_unit").notNull(),
    note: text("note").notNull().default(""),
    loggedAt: text("logged_at").notNull(),
    correctsLogId: text("corrects_log_id"),
    voidedAt: text("voided_at"),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("workout_set_logs_session_idx").on(table.sessionId, table.seq),
  ],
);

export const workoutActivityLogs = pgTable(
  "workout_activity_logs",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    performedOn: text("performed_on").notNull(),
    durationSeconds: integer("duration_seconds"),
    metrics:
      jsonb("metrics").$type<WeeklyRecap["activities"][number]["metrics"]>(),
    note: text("note"),
    createdAt: text("created_at").notNull(),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("workout_activity_logs_seat_date_idx").on(
      table.seat,
      table.performedOn,
    ),
  ],
);

export const workoutPersonalRecords = pgTable(
  "workout_personal_records",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    exerciseId: text("exercise_id").references(() => workoutExercises.id, {
      onDelete: "cascade",
    }),
    sessionId: text("session_id")
      .notNull()
      .references(() => workoutSessions.id, { onDelete: "cascade" }),
    value: doublePrecision("value").notNull(),
    achievedAt: text("achieved_at").notNull(),
  },
  (table) => [
    uniqueIndex("workout_personal_records_exercise_idx")
      .on(table.seat, table.kind, table.exerciseId)
      .where(sql`${table.exerciseId} is not null`),
    uniqueIndex("workout_personal_records_session_idx")
      .on(table.seat, table.kind)
      .where(sql`${table.exerciseId} is null`),
  ],
);

export const workoutHistory = pgTable(
  "workout_history",
  {
    id: text("id").primaryKey(),
    seat: integer("seat")
      .notNull()
      .references(() => members.seat, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    at: text("at").notNull(),
    summary: text("summary").notNull(),
    exerciseId: text("exercise_id"),
    routineId: text("routine_id"),
    sessionId: text("session_id"),
    activityId: text("activity_id"),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [index("workout_history_seat_seq_idx").on(table.seat, table.seq)],
);

export const kitchenRecipes = pgTable(
  "kitchen_recipes",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    nameKey: text("name_key").notNull(),
    summary: text("summary").notNull().default(""),
    servings: integer("servings"),
    prepMinutes: integer("prep_minutes"),
    cookMinutes: integer("cook_minutes"),
    ingredients: jsonb("ingredients")
      .$type<
        {
          quantity?: string;
          unit?: string;
          item: string;
          note?: string;
        }[]
      >()
      .notNull(),
    steps: jsonb("steps").$type<string[]>().notNull(),
    tags: jsonb("tags").$type<string[]>().notNull(),
    sourceUrl: text("source_url"),
    sourceTitle: text("source_title"),
    notes: text("notes").notNull().default(""),
    photoMediaType: text("photo_media_type"),
    photoData: text("photo_data"),
    searchText: text("search_text").notNull().default(""),
    createdBySeat: integer("created_by_seat")
      .notNull()
      .references(() => members.seat, { onDelete: "restrict" }),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    uniqueIndex("kitchen_recipes_name_key_idx").on(table.nameKey),
    index("kitchen_recipes_seq_idx").on(table.seq),
    check(
      "kitchen_recipes_created_by_seat_check",
      sql`${table.createdBySeat} in (1, 2)`,
    ),
    check("kitchen_recipes_revision_check", sql`${table.revision} >= 0`),
    check(
      "kitchen_recipes_photo_check",
      sql`(
        (${table.photoMediaType} is null and ${table.photoData} is null)
        or (
          ${table.photoMediaType} in ('image/jpeg', 'image/png', 'image/webp')
          and ${table.photoData} is not null
        )
      )`,
    ),
  ],
);

export const chores = pgTable(
  "chores",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    notes: text("notes").notNull().default(""),
    intervalCount: integer("interval_count").notNull(),
    intervalUnit: text("interval_unit")
      .$type<"days" | "weeks" | "months">()
      .notNull(),
    firstDueOn: text("first_due_on").notNull(),
    nextDueOn: text("next_due_on").notNull(),
    ownerSeat: integer("owner_seat").references(() => members.seat, {
      onDelete: "restrict",
    }),
    createdBySeat: integer("created_by_seat")
      .notNull()
      .references(() => members.seat, { onDelete: "restrict" }),
    archivedAt: text("archived_at"),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("chores_next_due_idx").on(table.nextDueOn),
    index("chores_archived_idx").on(table.archivedAt),
    check("chores_interval_count_check", sql`${table.intervalCount} >= 1`),
    check(
      "chores_interval_unit_check",
      sql`${table.intervalUnit} in ('days', 'weeks', 'months')`,
    ),
    check(
      "chores_owner_seat_check",
      sql`${table.ownerSeat} is null or ${table.ownerSeat} in (1, 2)`,
    ),
    check(
      "chores_created_by_seat_check",
      sql`${table.createdBySeat} in (1, 2)`,
    ),
    check("chores_revision_check", sql`${table.revision} >= 0`),
  ],
);

export const choreCompletions = pgTable(
  "chore_completions",
  {
    id: text("id").primaryKey(),
    choreId: text("chore_id")
      .notNull()
      .references(() => chores.id, { onDelete: "cascade" }),
    completedOn: text("completed_on").notNull(),
    completedBySeat: integer("completed_by_seat")
      .notNull()
      .references(() => members.seat, { onDelete: "restrict" }),
    previousNextDueOn: text("previous_next_due_on").notNull(),
    completedAt: text("completed_at").notNull(),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("chore_completions_chore_seq_idx").on(table.choreId, table.seq),
    check(
      "chore_completions_completed_by_seat_check",
      sql`${table.completedBySeat} in (1, 2)`,
    ),
  ],
);

export const todos = pgTable(
  "todos",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    dueOn: text("due_on"),
    category: text("category"),
    ownerSeat: integer("owner_seat").references(() => members.seat, {
      onDelete: "restrict",
    }),
    createdBySeat: integer("created_by_seat")
      .notNull()
      .references(() => members.seat, { onDelete: "restrict" }),
    completedAt: text("completed_at"),
    completedBySeat: integer("completed_by_seat").references(
      () => members.seat,
      { onDelete: "restrict" },
    ),
    archivedAt: text("archived_at"),
    revision: integer("revision").notNull().default(0),
    seq: integer("seq").generatedAlwaysAsIdentity(),
  },
  (table) => [
    index("todos_archived_completed_idx").on(
      table.archivedAt,
      table.completedAt,
    ),
    check(
      "todos_owner_seat_check",
      sql`${table.ownerSeat} is null or ${table.ownerSeat} in (1, 2)`,
    ),
    check("todos_created_by_seat_check", sql`${table.createdBySeat} in (1, 2)`),
    check(
      "todos_completed_by_seat_check",
      sql`${table.completedBySeat} is null or ${table.completedBySeat} in (1, 2)`,
    ),
    check("todos_revision_check", sql`${table.revision} >= 0`),
    check(
      "todos_category_check",
      sql`${table.category} is null or ${table.category} in ('errand', 'home', 'kitchen', 'household')`,
    ),
    check(
      "todos_completed_check",
      sql`(
        (${table.completedAt} is null and ${table.completedBySeat} is null)
        or (
          ${table.completedAt} is not null
          and ${table.completedBySeat} is not null
        )
      )`,
    ),
  ],
);
