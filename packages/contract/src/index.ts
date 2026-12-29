import { eventIterator, oc } from "@orpc/contract";
import { z } from "zod";

const name = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\d][\p{L}\d .'-]*$/u);
const unique = (values: unknown[]) => new Set(values).size === values.length;
const timeZone = z
  .string()
  .max(64)
  .refine((zone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return !/^[+-]/.test(zone);
    } catch {
      return false;
    }
  }, "Use an IANA time zone, like America/Boise.");

export const preferences = z.strictObject({
  displayName: name,
  timeZone,
  clock: z.enum(["12h", "24h"]),
});
export type Preferences = z.infer<typeof preferences>;

export const settings = z.strictObject({
  preferences,
});
export type Settings = z.infer<typeof settings>;

export const pushSubscriptionInput = z.strictObject({
  endpoint: z.string().url().max(2048),
  keys: z.strictObject({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInput>;

export const weekdays = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
const days = z.number().int().min(1).max(3650);
const amount = z.number().positive().max(1_000_000);

export const regimenKinds = ["peptide", "supplement"] as const;
export const regimenKind = z.enum(regimenKinds);
export type RegimenKind = z.infer<typeof regimenKind>;

export const peptideUnits = ["mg", "mcg"] as const;
export const doseUnit = z.enum(peptideUnits);
export type DoseUnit = z.infer<typeof doseUnit>;

export const supplementUnits = [
  "capsule",
  "tablet",
  "scoop",
  "drop",
  "mg",
  "mcg",
  "g",
  "IU",
] as const;
export const supplementUnit = z.enum(supplementUnits);
export type SupplementUnit = z.infer<typeof supplementUnit>;
export const regimenUnit = supplementUnit;
export type RegimenUnit = SupplementUnit;
export const U100_UNITS_PER_ML = 100;

export const entityId = z.ulid();

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function createUlid(now = Date.now()): string {
  let time = Math.floor(now);
  let timeChars = "";
  for (let i = 0; i < 10; i += 1) {
    timeChars = CROCKFORD[time % 32] + timeChars;
    time = Math.floor(time / 32);
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let randomChars = "";
  for (let i = 0; i < 16; i += 1) {
    randomChars += CROCKFORD[bytes[i] & 31];
  }
  return timeChars + randomChars;
}

const cycleFields = z.strictObject({
  kind: regimenKind,
  name,
  times: z
    .array(z.iso.time({ precision: -1 }))
    .min(1)
    .max(8)
    .refine(unique)
    .describe(
      "All local clock times as HH:mm. For a time change, set only name and times.",
    ),
  pattern: z
    .union([
      z.literal("daily"),
      z.strictObject({ every: days }),
      z.strictObject({
        days: z.array(z.enum(weekdays)).min(1).max(7).refine(unique),
      }),
    ])
    .describe(
      "Daily, explicit weekdays, or an interval. New peptide schedules need this or an on/off window.",
    ),
  start: z.iso
    .date()
    .describe("Only an explicit calendar date YYYY-MM-DD. Never a time."),
  end: z.iso
    .date()
    .nullable()
    .describe("Only a calendar date YYYY-MM-DD, or null to clear it."),
  window: z
    .strictObject({ on: days, off: days })
    .nullable()
    .describe(
      "Repeating on/off day counts. Independent of weekdays. Null for continuous.",
    ),
  item: name.optional().describe("Item this cycle belongs to."),
  dose: amount.optional().describe("Planned dose amount the member entered."),
  unit: regimenUnit.optional(),
});

export const cycle = cycleFields
  .refine(
    (c) => !c.end || c.end >= c.start,
    "End date must not precede the start.",
  )
  .refine(
    (c) =>
      c.kind !== "peptide" || !c.unit || c.unit === "mg" || c.unit === "mcg",
    "Peptide amounts use mg or mcg.",
  );
export type Cycle = z.infer<typeof cycle>;

const peptideItem = z.strictObject({
  id: entityId,
  kind: z.literal("peptide"),
  name,
  defaultAmount: amount,
  unit: doseUnit,
  notes: z.string().trim().max(240),
});
const supplementItem = z.strictObject({
  id: entityId,
  kind: z.literal("supplement"),
  name,
  defaultAmount: amount,
  unit: supplementUnit,
  notes: z.string().trim().max(240),
});
export const item = z.discriminatedUnion("kind", [peptideItem, supplementItem]);
export type Item = z.infer<typeof item>;

export const mix = z.strictObject({
  id: entityId,
  itemId: entityId,
  vialMg: amount,
  diluentMl: amount,
  mixedAt: z.iso.datetime({ offset: true }),
  beyondUseOn: z.iso.date().nullable(),
  depletedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type Mix = z.infer<typeof mix>;

export const occurrence = z.strictObject({
  id: entityId,
  kind: regimenKind,
  cycleName: name,
  itemId: entityId.nullable(),
  dueOn: z.iso.date(),
  time: z.iso.time({ precision: -1 }),
  amount: amount.nullable(),
  unit: regimenUnit.nullable(),
  status: z.enum(["due", "done", "skipped", "missed"]),
});
export type Occurrence = z.infer<typeof occurrence>;

export const doseLog = z.strictObject({
  id: entityId,
  itemId: entityId,
  mixId: entityId.nullable(),
  cycleName: name.nullable(),
  occurrenceId: entityId.nullable(),
  status: z.enum(["taken", "skipped"]),
  amount: amount.nullable(),
  unit: regimenUnit.nullable(),
  loggedAt: z.iso.datetime({ offset: true }),
  note: z.string().trim().max(240),
  correctsLogId: entityId.nullable(),
  voidedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type DoseLog = z.infer<typeof doseLog>;

export const historyEvent = z.strictObject({
  id: entityId,
  at: z.iso.datetime({ offset: true }),
  kind: z.enum([
    "item",
    "mix",
    "taken",
    "skipped",
    "corrected",
    "voided",
    "cycle",
    "cycleOff",
    "missed",
  ]),
  regimen: regimenKind,
  summary: z.string().trim().min(1).max(240),
});
export type HistoryEvent = z.infer<typeof historyEvent>;

export function describe(
  c: Omit<Cycle, "kind"> & { kind?: RegimenKind },
  clock: Preferences["clock"],
) {
  const when =
    c.pattern === "daily"
      ? "Daily"
      : "every" in c.pattern
        ? `Every ${c.pattern.every} days`
        : c.pattern.days.join(", ");
  const times = c.times.map((time) => {
    if (clock === "24h") return time;
    const h = Number(time.slice(0, 2));
    return `${h % 12 || 12}:${time.slice(3)} ${h >= 12 ? "PM" : "AM"}`;
  });
  const window = c.window
    ? `${c.window.on} days on, ${c.window.off} days off`
    : "Continuous";
  const dose =
    c.dose && c.unit ? `${c.dose} ${c.unit}` : "No planned amount saved";
  return [
    `${when} at ${times.join(", ")}`,
    window,
    `${c.start} – ${c.end ?? "No end date"}`,
    c.item ? `${c.item} · ${dose}` : dose,
  ];
}

const positive = z.number().positive();
export const dilutionInput = z.strictObject({
  vialMg: positive,
  diluentMl: positive,
  dose: positive,
  doseUnit,
  syringeMl: z.union([z.literal(0.3), z.literal(0.5), z.literal(1)]).optional(),
});
export type DilutionInput = z.infer<typeof dilutionInput>;

export const dilutionResult = z.strictObject({
  concentrationMgPerMl: z.number(),
  concentrationMcgPerMl: z.number(),
  drawMl: z.number(),
  syringeUnits: z.number(),
  mcgPerUnit: z.number(),
  dosesPerVial: z.number(),
  syringe: z.literal("U-100"),
  warnings: z.array(z.string()),
  label: z.string(),
});
export type DilutionResult = z.infer<typeof dilutionResult>;

export function calculateDilution(input: DilutionInput): DilutionResult {
  const parsed = dilutionInput.parse(input);
  const doseMg = parsed.doseUnit === "mcg" ? parsed.dose / 1000 : parsed.dose;
  const concentrationMgPerMl = parsed.vialMg / parsed.diluentMl;
  const drawMl = doseMg / concentrationMgPerMl;
  const syringeUnits = drawMl * U100_UNITS_PER_ML;
  const warnings: string[] = [];
  if (parsed.syringeMl && drawMl > parsed.syringeMl)
    warnings.push("Draw volume is larger than the selected syringe.");
  if (syringeUnits > 0 && syringeUnits < 2)
    warnings.push(
      "Syringe units are a small fraction and may be hard to read.",
    );
  return {
    concentrationMgPerMl,
    concentrationMcgPerMl: concentrationMgPerMl * 1000,
    drawMl,
    syringeUnits,
    mcgPerUnit: (concentrationMgPerMl * 1000) / U100_UNITS_PER_ML,
    dosesPerVial: parsed.vialMg / doseMg,
    syringe: "U-100",
    warnings,
    label:
      "Arithmetic on the values you entered. This is not a dose recommendation.",
  };
}

export function amountToMg(value: number, unit: z.infer<typeof doseUnit>) {
  return unit === "mcg" ? value / 1000 : value;
}

export const inlineMixInput = z.strictObject({
  vialMg: amount,
  diluentMl: amount,
  beyondUseOn: z.iso.date().nullable().optional(),
});
export type InlineMixInput = z.infer<typeof inlineMixInput>;

export function convertSyringeUnitsToMass(input: {
  vialMg: number;
  diluentMl: number;
  syringeUnits: number;
}): {
  syringe: "U-100";
  syringeUnits: number;
  drawMl: number;
  dose: number;
  unit: DoseUnit;
  concentrationMgPerMl: number;
} {
  const parsed = z
    .strictObject({
      vialMg: positive,
      diluentMl: positive,
      syringeUnits: positive,
    })
    .parse(input);
  const clean = (val: number) => Number(val.toPrecision(12));
  const round4 = (val: number) => Math.round(clean(val) * 10_000) / 10_000;
  const concentrationMgPerMl = clean(parsed.vialMg / parsed.diluentMl);
  const drawMl = clean(parsed.syringeUnits / U100_UNITS_PER_ML);
  const massMg = clean(
    (parsed.syringeUnits * parsed.vialMg) /
      (U100_UNITS_PER_ML * parsed.diluentMl),
  );
  const massMcg = clean(
    (parsed.syringeUnits * parsed.vialMg * 10) / parsed.diluentMl,
  );
  const useMg =
    massMcg > 1_000_000 || (massMg >= 1 && round4(massMg) === massMg);
  return {
    syringe: "U-100",
    syringeUnits: parsed.syringeUnits,
    drawMl,
    dose: useMg ? round4(massMg) : round4(massMcg),
    unit: useMg ? "mg" : "mcg",
    concentrationMgPerMl,
  };
}

const empty = z.strictObject({});
export const preview = z.strictObject({
  id: entityId,
  title: z.string(),
  changes: z
    .array(
      z.strictObject({
        label: z.string(),
        before: z.string(),
        after: z.string(),
      }),
    )
    .min(1),
});
export type Preview = z.infer<typeof preview>;

const post = (action: `${string}.${string}`) =>
  oc.route({ method: "POST", path: `/api/v1/${action}` });

export const peptideSaveItemInput = z.strictObject({
  name,
  defaultAmount: amount,
  unit: doseUnit,
  notes: z.string().trim().max(240).optional(),
});

const saveItemInput = z
  .strictObject({
    kind: regimenKind.optional(),
    name,
    defaultAmount: amount,
    unit: regimenUnit,
    notes: z.string().trim().max(240).optional(),
  })
  .refine(
    (input) =>
      (input.kind ?? "peptide") !== "peptide" ||
      input.unit === "mg" ||
      input.unit === "mcg",
    "Peptide amounts use mg or mcg.",
  );

const saveMixInput = z.strictObject({
  item: name,
  vialMg: amount,
  diluentMl: amount,
  beyondUseOn: z.iso.date().nullable().optional(),
});

export const settingsOperations = {
  getSettings: post("settings.get").input(empty).output(settings),
  updatePreferences: post("settings.updatePreferences")
    .input(preferences.partial())
    .output(preview),
};
export type SettingsOperation = keyof typeof settingsOperations;

export const saveCycleInput = cycleFields
  .partial()
  .required({ name: true })
  .extend({
    syringeUnits: amount
      .optional()
      .describe(
        "U-100 syringe markings (100 units = 1 ml) to convert to a fixed mg or mcg dose using a peptide mix. Never use for IU.",
      ),
    mix: inlineMixInput
      .optional()
      .describe(
        "Reconstituted vial strength in mg and diluent volume in ml when entered by the member.",
      ),
  });

export const healthOperations = {
  saveCycle: post("health.saveCycle").input(saveCycleInput).output(preview),
  endCycle: post("health.endCycle")
    .input(z.strictObject({ kind: regimenKind.optional(), name }))
    .output(preview),
  saveItem: post("health.saveItem").input(saveItemInput).output(preview),
  saveMix: post("health.saveMix").input(saveMixInput).output(preview),
};
export type HealthOperation = keyof typeof healthOperations;

export const regimenFacts = z.discriminatedUnion("section", [
  z.strictObject({
    kind: regimenKind,
    section: z.literal("items"),
    items: z.array(
      z.strictObject({ name, defaultAmount: amount, unit: regimenUnit }),
    ),
  }),
  z.strictObject({
    kind: regimenKind,
    section: z.literal("mixes"),
    mixes: z.array(
      z.strictObject({
        itemName: name,
        vialMg: amount,
        diluentMl: amount,
        mixedAt: mix.shape.mixedAt,
        beyondUseOn: mix.shape.beyondUseOn,
        depleted: z.boolean(),
      }),
    ),
  }),
  z.strictObject({
    kind: regimenKind,
    section: z.literal("schedules"),
    schedules: z.array(cycleFields.omit({ kind: true })),
  }),
  z.strictObject({
    kind: regimenKind,
    section: z.literal("today"),
    date: z.iso.date(),
    doses: z.array(
      occurrence
        .pick({
          cycleName: true,
          time: true,
          amount: true,
          unit: true,
          status: true,
        })
        .extend({ itemName: name.nullable() }),
    ),
  }),
]);
export type RegimenFacts = z.infer<typeof regimenFacts>;

// A write operation only prepares a review. There is exactly one commit endpoint.
export const operations = {
  ...settingsOperations,
  ...healthOperations,
  getRegimen: oc
    .input(
      z.strictObject({
        kind: regimenKind,
        section: z.enum(["items", "mixes", "schedules", "today"]),
      }),
    )
    .output(regimenFacts),
};
export type Operation = keyof typeof operations;
export type Input<K extends Operation> = z.infer<
  NonNullable<(typeof operations)[K]["~orpc"]["inputSchema"]>
>;

const member = z.strictObject({ sessionKey: entityId });
const replySource = z.strictObject({
  url: z.url().max(2048),
  title: z.string().trim().min(1).max(200).optional(),
});
export type ReplySource = z.infer<typeof replySource>;

const reply = z.strictObject({
  text: z.string(),
  preview: preview.optional(),
  settings: settings.optional(),
  sources: z.array(replySource).max(12).optional(),
  conversationId: entityId,
  turnId: entityId,
});
export type Reply = z.infer<typeof reply>;

const chatTurnInput = z.strictObject({
  message: z.string().trim().min(1).max(500),
  conversationId: entityId.optional(),
});
export type ChatTurnInput = z.infer<typeof chatTurnInput>;

export const chatTurnActivity = z.strictObject({
  thinking: z.string().max(32_000),
  tools: z
    .array(
      z.strictObject({
        type: z.literal("tool"),
        id: z.string().min(1).max(128),
        name: z.string().min(1).max(64),
        title: z.string().min(1).max(120),
        status: z.enum(["running", "done", "error"]),
        detail: z.string().max(240).optional(),
      }),
    )
    .max(24),
});
export type ChatTurnActivity = z.infer<typeof chatTurnActivity>;

export const chatTranscriptTurn = z.strictObject({
  id: entityId,
  question: z.string().trim().min(1).max(500),
  text: z.string(),
  preview: preview.optional(),
  settings: settings.optional(),
  sources: z.array(replySource).max(12).optional(),
  activity: chatTurnActivity.optional(),
  outcome: z.string().trim().min(1).max(240).optional(),
});
export type ChatTranscriptTurn = z.infer<typeof chatTranscriptTurn>;

export const chatConversationSummary = z.strictObject({
  id: entityId,
  title: z.string().trim().min(1).max(500),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type ChatConversationSummary = z.infer<typeof chatConversationSummary>;

export const chatConversation = z.strictObject({
  id: entityId,
  title: z.string().trim().min(1).max(500),
  updatedAt: z.iso.datetime({ offset: true }),
  turns: z.array(chatTranscriptTurn),
});
export type ChatConversation = z.infer<typeof chatConversation>;

const chatConversationPage = z.strictObject({
  items: z.array(chatConversationSummary),
  nextCursor: z.string().optional(),
});
export type ChatConversationPage = z.infer<typeof chatConversationPage>;

export const chatActivity = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("thinking"),
    delta: z.string().max(4000),
  }),
  z.strictObject({
    type: z.literal("tool"),
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(64),
    title: z.string().min(1).max(120),
    status: z.enum(["running", "done", "error"]),
    detail: z.string().max(240).optional(),
  }),
  z.strictObject({
    type: z.literal("text"),
    delta: z.string().max(4000),
  }),
  z.strictObject({
    type: z.literal("reply"),
    reply,
  }),
]);
export type ChatActivity = z.infer<typeof chatActivity>;

export const decideResult = z.strictObject({
  committed: z.boolean(),
});
export type DecideResult = z.infer<typeof decideResult>;

const login = z.strictObject({
  username: z.string().trim().min(1).max(48),
  password: z.string().min(1).max(256),
});
export type Login = z.infer<typeof login>;

const setupPassword = z.string().min(15).max(256);
const setup = z.strictObject({
  setupToken: z.string().min(1).max(256),
  sean: setupPassword,
  kelly: setupPassword,
});
export type Setup = z.infer<typeof setup>;

const todayDose = z.strictObject({
  occurrence,
  itemName: z.string(),
  mixId: entityId.nullable(),
  mixLabel: z.string().nullable(),
  drawUnits: z.number().nullable(),
  drawMl: z.number().nullable(),
});

export const today = z.strictObject({
  date: z.iso.date(),
  doses: z.array(todayDose),
  banners: z.array(
    z.strictObject({
      cycleName: name,
      message: z.string(),
    }),
  ),
  cycles: z.array(
    z.strictObject({
      name,
      status: z.enum(["on", "off", "ending", "upcoming", "ended"]),
      daysRemaining: z.number().int().nullable(),
    }),
  ),
  mixes: z.array(
    z.strictObject({
      id: entityId,
      itemName: name,
      remainingMg: z.number(),
      remainingDoses: z.number().nullable(),
      daysSinceMixed: z.number().int(),
      beyondUseOn: z.iso.date().nullable(),
      low: z.boolean(),
    }),
  ),
  streak: z.strictObject({
    current: z.number().int(),
    longest: z.number().int(),
  }),
});
export type Today = z.infer<typeof today>;

const historyPage = z.strictObject({
  items: z.array(historyEvent),
  nextCursor: z.string().optional(),
});
export type HistoryPage = z.infer<typeof historyPage>;

export const streak = z.strictObject({
  track: z.enum(["health.peptide", "health.supplement"]),
  current: z.number().int(),
  longest: z.number().int(),
});
export type Streak = z.infer<typeof streak>;

export const contract = {
  ...settingsOperations,
  ...healthOperations,
  login: post("identity.login").input(login).output(member),
  setupStatus: post("identity.setupStatus")
    .input(empty)
    .output(z.strictObject({ ready: z.boolean() })),
  setup: post("identity.setup").input(setup).output(empty),
  me: post("identity.me").input(empty).output(member),
  logout: post("identity.logout").input(empty).output(empty),
  getPushPublicKey: post("settings.getPushPublicKey")
    .input(z.strictObject({ endpoint: z.url().max(2048).optional() }))
    .output(
      z.strictObject({
        publicKey: z.string().nullable(),
        subscribed: z.boolean(),
      }),
    ),
  savePushSubscription: post("settings.savePushSubscription")
    .input(pushSubscriptionInput)
    .output(empty),
  sendTestNotification: post("settings.sendTestNotification")
    .input(z.strictObject({ endpoint: pushSubscriptionInput.shape.endpoint }))
    .output(
      z.strictObject({
        status: z.enum(["accepted", "expired", "unavailable", "failed"]),
      }),
    ),
  deletePushSubscription: post("settings.deletePushSubscription")
    .input(z.strictObject({ endpoint: z.string().url().max(2048) }))
    .output(empty),
  send: post("chat.send").input(chatTurnInput).output(reply),
  stream: post("chat.stream")
    .input(chatTurnInput)
    .output(eventIterator(chatActivity)),
  decide: post("chat.decide")
    .input(z.strictObject({ id: entityId, confirm: z.boolean() }))
    .output(decideResult),
  listConversations: post("chat.listConversations")
    .input(
      z.strictObject({
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
    )
    .output(chatConversationPage),
  getConversation: post("chat.getConversation")
    .input(z.strictObject({ id: entityId }))
    .output(chatConversation),
  renameConversation: post("chat.renameConversation")
    .input(
      z.strictObject({
        id: entityId,
        title: z.string().trim().min(1).max(500),
      }),
    )
    .output(chatConversationSummary),
  calculateDilution: post("health.calculateDilution")
    .input(dilutionInput)
    .output(dilutionResult),
  getToday: post("health.getToday")
    .input(z.strictObject({ kind: regimenKind }))
    .output(today),
  listHistory: post("health.listHistory")
    .input(
      z.strictObject({
        kind: regimenKind,
        itemId: entityId.optional(),
        from: z.iso.date().optional(),
        to: z.iso.date().optional(),
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
    )
    .output(historyPage),
  listItems: post("health.listItems")
    .input(z.strictObject({ kind: regimenKind }))
    .output(z.strictObject({ items: z.array(item) })),
  listMixes: post("health.listMixes")
    .input(z.strictObject({ kind: z.literal("peptide") }))
    .output(z.strictObject({ items: z.array(mix) })),
  listCycles: post("health.listCycles")
    .input(z.strictObject({ kind: regimenKind }))
    .output(z.strictObject({ items: z.array(cycle) })),
  listLogs: post("health.listLogs")
    .input(z.strictObject({ kind: regimenKind }))
    .output(z.strictObject({ items: z.array(doseLog) })),
  logDose: post("health.logDose")
    .input(
      z.strictObject({
        itemId: entityId,
        occurrenceId: entityId.optional(),
        mixId: entityId.optional(),
        amount: amount.optional(),
        unit: regimenUnit.optional(),
        note: z.string().trim().max(240).optional(),
      }),
    )
    .output(today),
  skipDose: post("health.skipDose")
    .input(
      z.strictObject({
        occurrenceId: entityId,
        reason: z.string().trim().max(240).optional(),
      }),
    )
    .output(today),
  correctLog: post("health.correctLog")
    .input(
      z.strictObject({
        logId: entityId,
        void: z.boolean().optional(),
        amount: amount.optional(),
        unit: regimenUnit.optional(),
      }),
    )
    .output(historyPage),
  listMyStreaks: post("health.listMyStreaks")
    .input(empty)
    .output(z.strictObject({ items: z.array(streak) })),
  listHouseholdStreaks: post("health.listHouseholdStreaks")
    .input(z.strictObject({ kind: regimenKind.optional() }))
    .output(
      z.strictObject({
        items: z.array(
          z.strictObject({
            displayName: z.string(),
            current: z.number().int(),
            longest: z.number().int(),
          }),
        ),
      }),
    ),
};
