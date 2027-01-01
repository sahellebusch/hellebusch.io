import type { EffortKind } from "@house/contract";

export function formatPlan(
  exercise:
    | {
        untilFailure: boolean;
        effortKind: EffortKind;
        plannedReps: number | null;
        plannedHoldSeconds: number | null;
      }
    | undefined,
) {
  if (!exercise) return "";
  if (exercise.untilFailure) return "until failure";
  if (exercise.effortKind === "hold") {
    return `${exercise.plannedHoldSeconds ?? ""}s`;
  }
  return String(exercise.plannedReps ?? "");
}

export function formatLogged(log: {
  reps: number | null;
  holdSeconds: number | null;
}) {
  if (log.holdSeconds != null) return `${log.holdSeconds}s`;
  return String(log.reps ?? "");
}

export function formatDisplayDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(year, month - 1, day));
}

export function isoFromDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dateFromIso(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function monthRange(month: Date) {
  const start = new Date(month.getFullYear(), month.getMonth(), 1);
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const from = new Date(start);
  from.setDate(start.getDate() - start.getDay());
  const to = new Date(end);
  to.setDate(end.getDate() + (6 - end.getDay()));
  return { from: isoFromDate(from), to: isoFromDate(to) };
}
