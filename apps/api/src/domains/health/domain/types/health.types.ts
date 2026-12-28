import { z } from "zod";

export const domainEntityId = z.ulid();

export const domainName = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\d][\p{L}\d .'-]*$/u);

export const domainWeekdays = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
export type DomainWeekday = (typeof domainWeekdays)[number];

export const domainRegimenKinds = ["peptide", "supplement"] as const;
export const domainRegimenKindSchema = z.enum(domainRegimenKinds);
export type DomainRegimenKind = z.infer<typeof domainRegimenKindSchema>;

export const domainDoseUnits = ["mg", "mcg"] as const;
export const domainDoseUnitSchema = z.enum(domainDoseUnits);
export type DomainDoseUnit = z.infer<typeof domainDoseUnitSchema>;

export const domainRegimenUnits = [
  "capsule",
  "tablet",
  "scoop",
  "drop",
  "mg",
  "mcg",
  "g",
  "IU",
] as const;
export const domainRegimenUnitSchema = z.enum(domainRegimenUnits);
export type DomainRegimenUnit = z.infer<typeof domainRegimenUnitSchema>;

export const domainAmountSchema = z.number().positive().max(1_000_000);
export const domainDaysSchema = z.number().int().min(1).max(3650);

export type DomainCyclePattern =
  | "daily"
  | { readonly every: number }
  | { readonly days: readonly DomainWeekday[] };

export interface DomainCycleWindow {
  readonly on: number;
  readonly off: number;
}

export interface DomainCycleSchedule {
  readonly kind: DomainRegimenKind;
  readonly name: string;
  readonly times: readonly string[];
  readonly pattern: DomainCyclePattern;
  readonly start: string;
  readonly end: string | null;
  readonly window: DomainCycleWindow | null;
  readonly item?: string;
  readonly dose?: number;
  readonly unit?: DomainRegimenUnit;
}

export type DomainOccurrenceStatus = "due" | "done" | "skipped" | "missed";

export interface HealthOccurrenceRecord {
  readonly id: string;
  readonly kind: DomainRegimenKind;
  readonly cycleName: string;
  readonly itemId: string | null;
  readonly dueOn: string;
  readonly time: string;
  readonly amount: number | null;
  readonly unit: DomainRegimenUnit | null;
  readonly status: DomainOccurrenceStatus;
}

export type DomainDoseLogStatus = "taken" | "skipped";

export interface HealthDoseLogRecord {
  readonly id: string;
  readonly itemId: string;
  readonly mixId: string | null;
  readonly cycleName: string | null;
  readonly occurrenceId: string | null;
  readonly status: DomainDoseLogStatus;
  readonly amount: number | null;
  readonly unit: DomainRegimenUnit | null;
  readonly loggedAt: string;
  readonly note: string;
  readonly correctsLogId: string | null;
  readonly voidedAt: string | null;
}

export type DomainHistoryEventKind =
  | "item"
  | "mix"
  | "taken"
  | "skipped"
  | "corrected"
  | "voided"
  | "cycle"
  | "cycleOff"
  | "missed";

export interface HealthHistoryEventRecord {
  readonly id: string;
  readonly at: string;
  readonly kind: DomainHistoryEventKind;
  readonly regimen: DomainRegimenKind;
  readonly summary: string;
}

export interface HealthHistoryPageRecord {
  readonly items: readonly HealthHistoryEventRecord[];
  readonly nextCursor?: string;
}

export type DomainCyclePhase = "on" | "off" | "ending" | "upcoming" | "ended";

export interface DomainTodayView {
  readonly date: string;
  readonly doses: ReadonlyArray<{
    readonly occurrence: HealthOccurrenceRecord;
    readonly itemName: string;
    readonly mixId: string | null;
    readonly mixLabel: string | null;
    readonly drawUnits: number | null;
    readonly drawMl: number | null;
  }>;
  readonly banners: ReadonlyArray<{
    readonly cycleName: string;
    readonly message: string;
  }>;
  readonly cycles: ReadonlyArray<{
    readonly name: string;
    readonly status: DomainCyclePhase;
    readonly daysRemaining: number | null;
  }>;
  readonly mixes: ReadonlyArray<{
    readonly id: string;
    readonly itemName: string;
    readonly remainingMg: number;
    readonly remainingDoses: number | null;
    readonly daysSinceMixed: number;
    readonly beyondUseOn: string | null;
    readonly low: boolean;
  }>;
  readonly streak: {
    readonly current: number;
    readonly longest: number;
  };
}

export const DOMAIN_U100_UNITS_PER_ML = 100;

export function domainAmountToMg(value: number, unit: DomainDoseUnit): number {
  return unit === "mcg" ? value / 1000 : value;
}

export function calculateDomainDilution(input: {
  readonly vialMg: number;
  readonly diluentMl: number;
  readonly dose: number;
  readonly doseUnit: DomainDoseUnit;
}): {
  readonly drawMl: number;
  readonly syringeUnits: number;
} {
  const doseMg = domainAmountToMg(input.dose, input.doseUnit);
  const concentrationMgPerMl = input.vialMg / input.diluentMl;
  const drawMl = doseMg / concentrationMgPerMl;
  const syringeUnits = drawMl * DOMAIN_U100_UNITS_PER_ML;
  return { drawMl, syringeUnits };
}

export function describeDomainCycle(
  cycle: Omit<DomainCycleSchedule, "kind"> & { kind?: DomainRegimenKind },
  clock: "12h" | "24h",
): string[] {
  const when =
    cycle.pattern === "daily"
      ? "Daily"
      : "every" in cycle.pattern
        ? `Every ${cycle.pattern.every} days`
        : cycle.pattern.days.join(", ");
  const times = cycle.times.map((time) => {
    if (clock === "24h") return time;
    const h = Number(time.slice(0, 2));
    return `${h % 12 || 12}:${time.slice(3)} ${h >= 12 ? "PM" : "AM"}`;
  });
  const window = cycle.window
    ? `${cycle.window.on} days on, ${cycle.window.off} days off`
    : "Continuous";
  const dose =
    cycle.dose && cycle.unit
      ? `${cycle.dose} ${cycle.unit}`
      : "No planned amount saved";
  return [
    `${when} at ${times.join(", ")}`,
    window,
    `${cycle.start} – ${cycle.end ?? "No end date"}`,
    cycle.item ? `${cycle.item} · ${dose}` : dose,
  ];
}
