import { z } from "zod";
import { SettingsRuleViolationError } from "../errors/settings.error";

const memberDisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\d][\p{L}\d .'-]*$/u);

const memberTimeZoneSchema = z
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

const memberPreferencesSchema = z.strictObject({
  displayName: memberDisplayNameSchema,
  timeZone: memberTimeZoneSchema,
  clock: z.enum(["12h", "24h"]),
});

const memberRemindersSchema = z.strictObject({
  doseDue: z.boolean(),
  doseMissed: z.boolean(),
  cycleEnding: z.boolean(),
  cycleOff: z.boolean(),
});

const memberSettingsSchema = z.strictObject({
  preferences: memberPreferencesSchema,
  reminders: memberRemindersSchema,
});

export type MemberPreferences = z.infer<typeof memberPreferencesSchema>;
export type MemberReminders = z.infer<typeof memberRemindersSchema>;
export type MemberSettingsData = z.infer<typeof memberSettingsSchema>;

export const MEMBER_REMINDER_LABELS: Record<keyof MemberReminders, string> = {
  doseDue: "Dose due",
  doseMissed: "Missed dose",
  cycleEnding: "Cycle ending",
  cycleOff: "Cycle off",
};

export interface MemberSettingsProps {
  readonly seat: number;
  readonly revision: number;
  readonly data: MemberSettingsData;
}

export class MemberSettingsAggregate {
  readonly seat: number;
  readonly revision: number;
  private readonly snapshot: MemberSettingsData;

  private constructor(props: MemberSettingsProps) {
    this.seat = props.seat;
    this.revision = props.revision;
    this.snapshot = structuredClone(props.data);
  }

  static create(props: {
    seat: number;
    revision: number;
    data: unknown;
  }): MemberSettingsAggregate {
    if (props.seat !== 1 && props.seat !== 2) {
      throw new SettingsRuleViolationError("Unknown household member.");
    }
    if (!Number.isInteger(props.revision) || props.revision < 0) {
      throw new SettingsRuleViolationError("Invalid member revision.");
    }
    const parsed = memberSettingsSchema.safeParse(props.data);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new SettingsRuleViolationError(
        issue?.message ?? "Invalid member settings.",
      );
    }
    return new MemberSettingsAggregate({
      seat: props.seat,
      revision: props.revision,
      data: parsed.data,
    });
  }

  get data(): MemberSettingsData {
    return structuredClone(this.snapshot);
  }

  replaceData(nextData: unknown): MemberSettingsAggregate {
    return MemberSettingsAggregate.create({
      seat: this.seat,
      revision: this.revision,
      data: nextData,
    });
  }
}
