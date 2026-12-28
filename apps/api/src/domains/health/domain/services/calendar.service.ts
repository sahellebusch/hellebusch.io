import type { HealthItemEntity } from "../entities/health-item.entity";
import type {
  DomainCyclePhase,
  DomainCycleSchedule,
  DomainRegimenKind,
} from "../types/health.types";

const WEEKDAY_INDEX = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export type CycleScheduleShape = Omit<DomainCycleSchedule, "kind"> & {
  kind?: DomainRegimenKind;
};

export class CalendarDomainService {
  localDate(timeZone: string, at = new Date()): string {
    return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(at);
  }

  addDays(iso: string, count: number): string {
    const [year, month, day] = iso.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + count));
    return next.toISOString().slice(0, 10);
  }

  daysBetween(from: string, to: string): number {
    const start = Date.parse(`${from}T00:00:00Z`);
    const end = Date.parse(`${to}T00:00:00Z`);
    return Math.round((end - start) / 86_400_000);
  }

  weekdayOf(iso: string): (typeof WEEKDAY_INDEX)[number] {
    const [year, month, day] = iso.split("-").map(Number);
    return WEEKDAY_INDEX[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  }

  cycleDay(cycle: CycleScheduleShape, date: string): DomainCyclePhase {
    if (date < cycle.start) return "upcoming";
    if (cycle.end && date > cycle.end) return "ended";
    if (!cycle.window) return "on";
    const elapsed = this.daysBetween(cycle.start, date);
    const period = cycle.window.on + cycle.window.off;
    const position = elapsed % period;
    if (position < cycle.window.on) {
      return position === cycle.window.on - 1 ? "ending" : "on";
    }
    return "off";
  }

  matchesPattern(cycle: CycleScheduleShape, date: string): boolean {
    if (cycle.pattern === "daily") return true;
    if ("every" in cycle.pattern) {
      return this.daysBetween(cycle.start, date) % cycle.pattern.every === 0;
    }
    return cycle.pattern.days.includes(this.weekdayOf(date));
  }

  dueOn(cycle: CycleScheduleShape, date: string): boolean {
    const phase = this.cycleDay(cycle, date);
    return (
      (phase === "on" || phase === "ending") && this.matchesPattern(cycle, date)
    );
  }

  daysRemaining(cycle: CycleScheduleShape, date: string): number | null {
    const phase = this.cycleDay(cycle, date);
    if (phase !== "on" && phase !== "ending") return null;
    if (cycle.window) {
      const elapsed = this.daysBetween(cycle.start, date);
      const position = elapsed % (cycle.window.on + cycle.window.off);
      return cycle.window.on - position;
    }
    if (!cycle.end) return null;
    return this.daysBetween(date, cycle.end) + 1;
  }

  localStamp(timeZone: string, at = new Date()): string {
    const date = this.localDate(timeZone, at);
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at);
    const offset =
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        timeZoneName: "shortOffset",
      })
        .formatToParts(at)
        .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
    const match = offset.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    const isoOffset = match
      ? `${match[1]}${match[2].padStart(2, "0")}:${(match[3] ?? "00").padStart(2, "0")}`
      : "+00:00";
    return `${date}T${time}:00${isoOffset}`;
  }

  itemForCycle(
    items: readonly HealthItemEntity[],
    cycle: CycleScheduleShape,
  ): HealthItemEntity | undefined {
    const kind = cycle.kind ?? "peptide";
    const target = (cycle.item ?? cycle.name).toLowerCase();
    return items.find(
      (item) => item.kind === kind && item.name.toLowerCase() === target,
    );
  }
}
