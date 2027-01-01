import { DateTime } from "luxon";
import { ChoresRuleViolationError } from "../errors/chores.error";

export class CalendarDateValueObject {
  readonly iso: string;

  private constructor(iso: string) {
    this.iso = iso;
  }

  static create(value: unknown, label = "date"): CalendarDateValueObject {
    if (typeof value !== "string") {
      throw new ChoresRuleViolationError(`Use a calendar ${label}.`);
    }
    const parsed = DateTime.fromISO(value, { zone: "utc" });
    if (!parsed.isValid || parsed.toISODate() !== value) {
      throw new ChoresRuleViolationError(`Use a calendar ${label} YYYY-MM-DD.`);
    }
    return new CalendarDateValueObject(value);
  }
}
