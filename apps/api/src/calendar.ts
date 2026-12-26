import type { Cycle, Settings } from "@house/contract";

const weekdayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function localDate(timeZone: string, at = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(at);
}

export function addDays(iso: string, count: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + count));
  return next.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

export function weekdayOf(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return weekdayIndex[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function cycleDay(cycle: Cycle, date: string) {
  if (date < cycle.start) return "upcoming" as const;
  if (cycle.end && date > cycle.end) return "ended" as const;
  if (!cycle.window) return "on" as const;
  const elapsed = daysBetween(cycle.start, date);
  const period = cycle.window.on + cycle.window.off;
  const position = elapsed % period;
  if (position < cycle.window.on)
    return position === cycle.window.on - 1
      ? ("ending" as const)
      : ("on" as const);
  return "off" as const;
}

export function matchesPattern(cycle: Cycle, date: string) {
  if (cycle.pattern === "daily") return true;
  if ("every" in cycle.pattern)
    return daysBetween(cycle.start, date) % cycle.pattern.every === 0;
  return cycle.pattern.days.includes(weekdayOf(date));
}

export function dueOn(cycle: Cycle, date: string) {
  const phase = cycleDay(cycle, date);
  return (phase === "on" || phase === "ending") && matchesPattern(cycle, date);
}

export function daysRemaining(cycle: Cycle, date: string) {
  const phase = cycleDay(cycle, date);
  if (phase !== "on" && phase !== "ending") return null;
  if (cycle.window) {
    const elapsed = daysBetween(cycle.start, date);
    const position = elapsed % (cycle.window.on + cycle.window.off);
    return cycle.window.on - position;
  }
  if (!cycle.end) return null;
  return daysBetween(date, cycle.end) + 1;
}

export function localStamp(timeZone: string, at = new Date()) {
  const date = localDate(timeZone, at);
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

export function itemForCycle(data: Settings, cycle: Cycle) {
  if (cycle.item)
    return data.items.find(
      (item) => item.name.toLowerCase() === cycle.item!.toLowerCase(),
    );
  return data.items.find(
    (item) => item.name.toLowerCase() === cycle.name.toLowerCase(),
  );
}
