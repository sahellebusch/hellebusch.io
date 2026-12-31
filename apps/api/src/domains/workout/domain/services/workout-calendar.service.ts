import type { DomainWeekday } from "../types/workout.types";

const WEEKDAY_INDEX = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export class WorkoutCalendarDomainService {
  localDate(timeZone: string, at = new Date()): string {
    return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(at);
  }

  localStamp(timeZone: string, at = new Date()): string {
    const date = this.localDate(timeZone, at);
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(at);
    return `${date}T${time}`;
  }

  addDays(iso: string, count: number): string {
    const [year, month, day] = iso.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + count));
    return next.toISOString().slice(0, 10);
  }

  weekdayOf(iso: string): DomainWeekday {
    const [year, month, day] = iso.split("-").map(Number);
    return WEEKDAY_INDEX[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  }

  weekStart(iso: string): string {
    const weekday = this.weekdayOf(iso);
    const offset = weekday === "Sun" ? 6 : WEEKDAY_INDEX.indexOf(weekday) - 1;
    return this.addDays(iso, -offset);
  }
}
