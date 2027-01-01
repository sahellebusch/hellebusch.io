import { DateTime } from "luxon";
import { ChoresRuleViolationError } from "../errors/chores.error";
import type { ChoreBucket, ChoreIntervalRecord } from "../types/chores.types";
import { CalendarDateValueObject } from "../value-objects/calendar-date.value-object";

export class ChoreScheduleDomainService {
  localToday(timeZone: string, at: DateTime = DateTime.now()): string {
    const local = at.setZone(timeZone);
    if (!local.isValid) {
      throw new ChoresRuleViolationError("Use a valid household time zone.");
    }
    const iso = local.toISODate();
    if (!iso) {
      throw new ChoresRuleViolationError("Could not read today's date.");
    }
    return iso;
  }

  completedOn(
    completedAt: string | null,
    timeZone: string,
    today: string,
  ): boolean {
    if (!completedAt) return false;
    const local = DateTime.fromISO(completedAt, { setZone: true }).setZone(
      timeZone,
    );
    return local.toISODate() === today;
  }

  nextDueAfterEdit(
    hasCompletions: boolean,
    firstDueOn: string,
    currentNextDueOn: string,
  ): string {
    return hasCompletions ? currentNextDueOn : firstDueOn;
  }

  localDateTime(timeZone: string, at: DateTime = DateTime.now()): string {
    const local = at.setZone(timeZone);
    const iso = local.toISO();
    if (!iso) {
      throw new ChoresRuleViolationError("Could not read the current time.");
    }
    return iso;
  }

  addInterval(iso: string, interval: ChoreIntervalRecord): string {
    const start = this.parse(iso);
    const next =
      interval.unit === "days"
        ? start.plus({ days: interval.count })
        : interval.unit === "weeks"
          ? start.plus({ weeks: interval.count })
          : start.plus({ months: interval.count });
    const result = next.toISODate();
    if (!result) {
      throw new ChoresRuleViolationError(
        "Could not compute the next due date.",
      );
    }
    return result;
  }

  daysBetween(from: string, to: string): number {
    return Math.round(this.parse(to).diff(this.parse(from), "days").days);
  }

  addDays(iso: string, count: number): string {
    const result = this.parse(iso).plus({ days: count }).toISODate();
    if (!result) {
      throw new ChoresRuleViolationError("Could not compute that date.");
    }
    return result;
  }

  bucket(nextDueOn: string, today: string): ChoreBucket {
    if (nextDueOn < today) return "overdue";
    if (nextDueOn === today) return "due";
    if (nextDueOn <= this.addDays(today, 7)) return "upcoming";
    return "later";
  }

  overdueDays(nextDueOn: string, today: string): number {
    if (nextDueOn >= today) return 0;
    return this.daysBetween(nextDueOn, today);
  }

  scheduleLabel(interval: ChoreIntervalRecord): string {
    if (interval.unit === "days" && interval.count === 1) return "Daily";
    if (interval.unit === "days") return `Every ${interval.count} days`;
    if (interval.unit === "weeks" && interval.count === 1) return "Weekly";
    if (interval.unit === "weeks" && interval.count === 2) {
      return "Every 2 weeks";
    }
    if (interval.unit === "weeks") return `Every ${interval.count} weeks`;
    if (interval.unit === "months" && interval.count === 1) return "Monthly";
    return `Every ${interval.count} months`;
  }

  displayDate(iso: string): string {
    return this.parse(iso).toFormat("ccc, LLL d");
  }

  shortDate(iso: string): string {
    return this.parse(iso).toFormat("LLL d");
  }

  private parse(iso: string): DateTime {
    CalendarDateValueObject.create(iso);
    return DateTime.fromISO(iso, { zone: "utc" });
  }
}
