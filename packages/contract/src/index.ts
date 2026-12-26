import { oc } from "@orpc/contract";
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
export const reminders = z.strictObject({
  doseDue: z.boolean(),
  doseMissed: z.boolean(),
  cycleEnding: z.boolean(),
  cycleOff: z.boolean(),
});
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
const cycleFields = z.strictObject({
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
      "Only for daily, explicit weekdays or an interval. Omit for on/off windows.",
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
});
export const cycle = cycleFields.refine(
  (c) => !c.end || c.end >= c.start,
  "End date must not precede the start.",
);
export const settings = z.strictObject({
  preferences,
  reminders,
  cycles: z.array(cycle).max(32),
});
export type Settings = z.infer<typeof settings>;
export type Cycle = z.infer<typeof cycle>;
export const reminderLabels = {
  doseDue: "Dose due",
  doseMissed: "Missed dose",
  cycleEnding: "Cycle ending",
  cycleOff: "Cycle off",
} as const;

export function describe(c: Cycle, clock: Settings["preferences"]["clock"]) {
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
  return [
    `${when} at ${times.join(", ")}`,
    window,
    `${c.start} – ${c.end ?? "No end date"}`,
  ];
}

const empty = z.strictObject({});
const preview = z.strictObject({
  id: z.uuid(),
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
// A write operation only prepares a review. There is exactly one commit endpoint.
export const operations = {
  getSettings: post("settings.get").input(empty).output(settings),
  saveCycle: post("regimen.saveCycle")
    .input(cycleFields.partial().required({ name: true }))
    .output(preview),
  endCycle: post("regimen.endCycle")
    .input(z.strictObject({ name }))
    .output(preview),
  updateReminders: post("notify.updateReminders")
    .input(reminders.partial())
    .output(preview),
  updatePreferences: post("settings.updatePreferences")
    .input(preferences.partial())
    .output(preview),
};
export type Operation = keyof typeof operations;
export type Input<K extends Operation> = z.infer<
  NonNullable<(typeof operations)[K]["~orpc"]["inputSchema"]>
>;
const member = z.strictObject({ sessionKey: z.uuid() });
const reply = z.strictObject({
  text: z.string(),
  preview: preview.optional(),
  settings: settings.optional(),
});
export type Reply = z.infer<typeof reply>;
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
export const contract = {
  ...operations,
  login: post("identity.login").input(login).output(member),
  setupStatus: post("identity.setupStatus")
    .input(empty)
    .output(z.strictObject({ ready: z.boolean() })),
  setup: post("identity.setup").input(setup).output(empty),
  me: post("identity.me").input(empty).output(member),
  logout: post("identity.logout").input(empty).output(empty),
  send: post("chat.send")
    .input(z.strictObject({ message: z.string().trim().min(1).max(500) }))
    .output(reply),
  decide: post("chat.decide")
    .input(z.strictObject({ id: z.uuid(), confirm: z.boolean() }))
    .output(settings),
};
