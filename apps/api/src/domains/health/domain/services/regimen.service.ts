import { randomUUID } from "node:crypto";
import {
  amountToMg,
  calculateDilution,
  type Cycle,
  type DoseLog,
  type Item,
  type Mix,
  type Occurrence,
  type RegimenKind,
  type RegimenUnit,
  type Today,
} from "@house/contract";
import type { HealthHistoryRecord } from "../entities/health-records.entity";
import { HealthRuleViolationError } from "../errors/health.error";
import { CalendarDomainService } from "./calendar.service";
import { StreakDomainService } from "./streak.service";

export interface LogDoseParams {
  readonly itemId: string;
  readonly occurrenceId?: string;
  readonly mixId?: string;
  readonly amount?: number;
  readonly unit?: RegimenUnit;
  readonly note?: string;
}

export interface SkipDoseParams {
  readonly occurrenceId: string;
  readonly reason?: string;
}

export interface CorrectLogParams {
  readonly logId: string;
  readonly void?: boolean;
  readonly amount?: number;
  readonly unit?: RegimenUnit;
}

export interface ReconciliationPlan {
  readonly markMissedIds: ReadonlyArray<{
    readonly id: string;
    readonly kind: RegimenKind;
    readonly cycleName: string;
    readonly dueOn: string;
    readonly itemId: string | null;
  }>;
  readonly newOccurrences: readonly Occurrence[];
  readonly stamp: string;
}

export interface LogDosePlan {
  readonly log: DoseLog;
  readonly kind: RegimenKind;
  readonly occurrenceIdToComplete: string | null;
  readonly depletedMix: {
    readonly id: string;
    readonly depletedAt: string;
  } | null;
  readonly history: HealthHistoryRecord;
}

export interface SkipDosePlan {
  readonly log: DoseLog;
  readonly kind: RegimenKind;
  readonly occurrenceIdToSkip: string;
  readonly history: HealthHistoryRecord;
}

export interface CorrectLogPlan {
  readonly voidedLogId: string;
  readonly voidedAt: string;
  readonly kind: RegimenKind;
  readonly replacementLog: DoseLog | null;
  readonly occurrenceTransition: {
    readonly id: string;
    readonly status: Occurrence["status"];
  } | null;
  readonly depletedMix: {
    readonly id: string;
    readonly depletedAt: string;
  } | null;
  readonly history: HealthHistoryRecord;
}

function isPeptideUnit(
  unit: RegimenUnit | null | undefined,
): unit is "mg" | "mcg" {
  return unit === "mg" || unit === "mcg";
}

export class RegimenDomainService {
  private readonly calendar = new CalendarDomainService();
  private readonly streaks = new StreakDomainService();

  planReconciliation(params: {
    cycles: readonly Cycle[];
    items: readonly Item[];
    existingOccurrences: readonly Occurrence[];
    today: string;
    stamp: string;
  }): ReconciliationPlan {
    const { cycles, items, existingOccurrences, today, stamp } = params;

    const markMissedIds = existingOccurrences
      .filter((row) => row.status === "due" && row.dueOn < today)
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        cycleName: row.cycleName,
        dueOn: row.dueOn,
        itemId: row.itemId,
      }));

    const existingKeys = new Set(
      existingOccurrences.map(
        (row) => `${row.kind}:${row.cycleName}:${row.dueOn}:${row.time}`,
      ),
    );
    const newOccurrences: Occurrence[] = [];
    const earliest = this.calendar.addDays(today, -90);

    for (const cycle of cycles) {
      const item = this.calendar.itemForCycle(items, cycle);
      let day =
        cycle.start.localeCompare(earliest) < 0 ? earliest : cycle.start;
      for (; day <= today; day = this.calendar.addDays(day, 1)) {
        if (!this.calendar.dueOn(cycle, day)) continue;
        for (const time of cycle.times) {
          const slotKey = `${cycle.kind}:${cycle.name}:${day}:${time}`;
          if (existingKeys.has(slotKey)) continue;
          existingKeys.add(slotKey);
          newOccurrences.push({
            id: randomUUID(),
            kind: cycle.kind,
            cycleName: cycle.name,
            itemId: item?.id ?? null,
            dueOn: day,
            time,
            amount: cycle.dose ?? item?.defaultAmount ?? null,
            unit: cycle.unit ?? item?.unit ?? null,
            status: day < today ? "missed" : "due",
          });
        }
      }
    }

    return { markMissedIds, newOccurrences, stamp };
  }

  planLogDose(params: {
    seat: number;
    items: readonly Item[];
    mixes: readonly Mix[];
    logs: readonly DoseLog[];
    occurrences: readonly Occurrence[];
    input: LogDoseParams;
    today: string;
    stamp: string;
  }): LogDosePlan {
    const { seat, items, mixes, logs, occurrences, input, today, stamp } =
      params;
    const item = items.find((row) => row.id === input.itemId);
    if (!item) {
      const expectedOccurrence = input.occurrenceId
        ? occurrences.find((row) => row.id === input.occurrenceId)
        : undefined;
      const expectedKind: RegimenKind = expectedOccurrence
        ? expectedOccurrence.kind
        : input.unit && !isPeptideUnit(input.unit)
          ? "supplement"
          : "peptide";
      throw new HealthRuleViolationError(
        `That ${expectedKind} item was not found.`,
      );
    }

    if (item.kind === "peptide" && input.unit && !isPeptideUnit(input.unit)) {
      throw new HealthRuleViolationError("Peptide amounts use mg or mcg.");
    }

    const occurrence = input.occurrenceId
      ? occurrences.find((row) => row.id === input.occurrenceId)
      : occurrences.find(
          (row) =>
            row.itemId === item.id &&
            row.dueOn === today &&
            row.status === "due",
        );

    if (input.occurrenceId && !occurrence) {
      throw new HealthRuleViolationError("That scheduled dose was not found.");
    }
    if (
      occurrence &&
      ((occurrence.itemId && occurrence.itemId !== item.id) ||
        occurrence.kind !== item.kind)
    ) {
      throw new HealthRuleViolationError(
        "That scheduled dose does not belong to this item.",
      );
    }
    if (occurrence && occurrence.status !== "due") {
      throw new HealthRuleViolationError("That dose is already logged.");
    }

    if (item.kind !== "peptide" && input.mixId) {
      throw new HealthRuleViolationError(
        "Mixes are only supported for peptide items.",
      );
    }

    const mix =
      item.kind === "peptide"
        ? input.mixId
          ? mixes.find((row) => row.id === input.mixId)
          : this.activeMix(mixes, item.id)
        : undefined;
    if (input.mixId && (!mix || mix.itemId !== item.id)) {
      throw new HealthRuleViolationError(
        "That mix does not belong to this item.",
      );
    }

    const amount = input.amount ?? occurrence?.amount ?? item.defaultAmount;
    const unit = input.unit ?? occurrence?.unit ?? item.unit;

    const log: DoseLog = {
      id: randomUUID(),
      itemId: item.id,
      mixId: mix?.id ?? null,
      cycleName: occurrence?.cycleName ?? null,
      occurrenceId: occurrence?.id ?? null,
      status: "taken",
      amount,
      unit,
      loggedAt: stamp,
      note: input.note ?? "",
      correctsLogId: null,
      voidedAt: null,
    };

    const nextLogs = [...logs, log];
    const depletedMix =
      mix && this.remainingMg(mix, nextLogs) <= 0
        ? { id: mix.id, depletedAt: stamp }
        : null;

    return {
      log,
      kind: item.kind,
      occurrenceIdToComplete: occurrence?.id ?? null,
      depletedMix,
      history: {
        id: randomUUID(),
        seat,
        regimen: item.kind,
        kind: "taken",
        at: stamp,
        summary: `Logged ${item.name} ${amount} ${unit}`,
        itemId: item.id,
      },
    };
  }

  planSkipDose(params: {
    seat: number;
    items: readonly Item[];
    occurrences: readonly Occurrence[];
    input: SkipDoseParams;
    stamp: string;
  }): SkipDosePlan {
    const { seat, items, occurrences, input, stamp } = params;
    const occurrence = occurrences.find((row) => row.id === input.occurrenceId);
    if (!occurrence) {
      throw new HealthRuleViolationError("That scheduled dose was not found.");
    }
    if (occurrence.status !== "due") {
      throw new HealthRuleViolationError("That dose is already logged.");
    }

    const item = items.find((row) => row.id === occurrence.itemId);
    if (!item) {
      throw new HealthRuleViolationError(
        `Save a ${occurrence.kind} item for this cycle before skipping.`,
      );
    }

    const log: DoseLog = {
      id: randomUUID(),
      itemId: item.id,
      mixId: null,
      cycleName: occurrence.cycleName,
      occurrenceId: occurrence.id,
      status: "skipped",
      amount: occurrence.amount,
      unit: occurrence.unit,
      loggedAt: stamp,
      note: input.reason ?? "",
      correctsLogId: null,
      voidedAt: null,
    };

    return {
      log,
      kind: item.kind,
      occurrenceIdToSkip: occurrence.id,
      history: {
        id: randomUUID(),
        seat,
        regimen: item.kind,
        kind: "skipped",
        at: stamp,
        summary: `Skipped ${item.name ?? occurrence.cycleName}`,
        itemId: item.id,
      },
    };
  }

  planCorrectLog(params: {
    seat: number;
    items: readonly Item[];
    mixes: readonly Mix[];
    logs: readonly DoseLog[];
    occurrences: readonly Occurrence[];
    input: CorrectLogParams;
    stamp: string;
  }): CorrectLogPlan {
    const { seat, items, mixes, logs, occurrences, input, stamp } = params;
    const original = logs.find((row) => row.id === input.logId);
    if (!original || original.voidedAt) {
      throw new HealthRuleViolationError("That log was not found.");
    }
    const item = items.find((row) => row.id === original.itemId);
    const kind: RegimenKind = item?.kind ?? "peptide";
    if (
      !input.void &&
      kind === "peptide" &&
      input.unit &&
      !isPeptideUnit(input.unit)
    ) {
      throw new HealthRuleViolationError("Peptide amounts use mg or mcg.");
    }

    const replacementLog: DoseLog | null = input.void
      ? null
      : {
          ...original,
          id: randomUUID(),
          amount: input.amount ?? original.amount,
          unit: input.unit ?? original.unit,
          loggedAt: stamp,
          correctsLogId: original.id,
          voidedAt: null,
        };

    const linkedOccurrence = original.occurrenceId
      ? occurrences.find((row) => row.id === original.occurrenceId)
      : undefined;

    const occurrenceTransition = linkedOccurrence
      ? {
          id: linkedOccurrence.id,
          status: (input.void
            ? "due"
            : original.status === "taken"
              ? "done"
              : "skipped") as Occurrence["status"],
        }
      : null;

    let depletedMix: { id: string; depletedAt: string } | null = null;
    if (!input.void && original.mixId) {
      const mix = mixes.find((row) => row.id === original.mixId);
      if (mix) {
        const simulatedLogs = logs.map((row) =>
          row.id === original.id ? { ...row, voidedAt: stamp } : row,
        );
        if (replacementLog) simulatedLogs.push(replacementLog);
        if (this.remainingMg(mix, simulatedLogs) <= 0) {
          depletedMix = { id: mix.id, depletedAt: stamp };
        }
      }
    }

    return {
      voidedLogId: original.id,
      voidedAt: stamp,
      kind,
      replacementLog,
      occurrenceTransition,
      depletedMix,
      history: {
        id: randomUUID(),
        seat,
        regimen: kind,
        kind: input.void ? "voided" : "corrected",
        at: stamp,
        summary: input.void ? "Voided a dose log" : "Corrected a dose log",
        itemId: item?.id ?? null,
      },
    };
  }

  buildTodayView(params: {
    kind: RegimenKind;
    date: string;
    cycles: readonly Cycle[];
    items: readonly Item[];
    mixes: readonly Mix[];
    logs: readonly DoseLog[];
    occurrences: readonly Occurrence[];
  }): Today {
    const { kind, date, cycles, items, mixes, logs, occurrences } = params;

    const matchingOccurrences = occurrences.filter((row) => row.kind === kind);
    const doses = matchingOccurrences
      .filter((row) => row.dueOn === date)
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((occurrence) => this.describeDose(items, mixes, occurrence, kind));

    const cyclesForKind = cycles.filter((cycle) => cycle.kind === kind);
    const banners = cyclesForKind.flatMap((cycle) => {
      const phase = this.calendar.cycleDay(cycle, date);
      if (phase === "off" || phase === "ending" || phase === "ended") {
        return [
          {
            cycleName: cycle.name,
            message:
              phase === "ending"
                ? `${cycle.name} ends its on window today. Turn the cycle off when you are ready.`
                : `${cycle.name} is in an off period. Turn the cycle off to stop new doses.`,
          },
        ];
      }
      return [];
    });

    return {
      date,
      doses,
      banners,
      cycles: cyclesForKind.map((cycle) => ({
        name: cycle.name,
        status: this.calendar.cycleDay(cycle, date),
        daysRemaining: this.calendar.daysRemaining(cycle, date),
      })),
      mixes:
        kind === "peptide"
          ? mixes
              .filter((mix) => !mix.depletedAt)
              .map((mix) => {
                const item = items.find(
                  (row) => row.id === mix.itemId && row.kind === "peptide",
                );
                const remainingMg = this.remainingMg(mix, logs);
                const doseMg =
                  item && item.kind === "peptide"
                    ? amountToMg(item.defaultAmount, item.unit)
                    : undefined;
                const remainingDoses =
                  doseMg && doseMg > 0 ? remainingMg / doseMg : null;
                return {
                  id: mix.id,
                  itemName: item?.name ?? "Peptide",
                  remainingMg,
                  remainingDoses,
                  daysSinceMixed: Math.max(
                    0,
                    this.calendar.daysBetween(mix.mixedAt.slice(0, 10), date),
                  ),
                  beyondUseOn: mix.beyondUseOn,
                  low: remainingDoses !== null && remainingDoses <= 3,
                };
              })
          : [],
      streak: this.streaks.calculateStreak(matchingOccurrences, date),
    };
  }

  private describeDose(
    items: readonly Item[],
    mixes: readonly Mix[],
    occurrence: Occurrence,
    kind: RegimenKind,
  ) {
    const item = items.find((row) => row.id === occurrence.itemId);
    const mix =
      kind === "peptide" && occurrence.itemId
        ? this.activeMix(mixes, occurrence.itemId)
        : undefined;
    let drawUnits: number | null = null;
    let drawMl: number | null = null;
    if (mix && occurrence.amount && isPeptideUnit(occurrence.unit)) {
      const result = calculateDilution({
        vialMg: mix.vialMg,
        diluentMl: mix.diluentMl,
        dose: occurrence.amount,
        doseUnit: occurrence.unit,
      });
      drawUnits = result.syringeUnits;
      drawMl = result.drawMl;
    }
    return {
      occurrence,
      itemName: item?.name ?? occurrence.cycleName,
      mixId: mix?.id ?? null,
      mixLabel: mix ? `${mix.vialMg} mg in ${mix.diluentMl} ml` : null,
      drawUnits,
      drawMl,
    };
  }

  private activeMix(mixes: readonly Mix[], itemId: string): Mix | undefined {
    return mixes
      .filter((mix) => mix.itemId === itemId && !mix.depletedAt)
      .sort((a, b) => b.mixedAt.localeCompare(a.mixedAt))[0];
  }

  private remainingMg(mix: Mix, logs: readonly DoseLog[]): number {
    const used = logs
      .filter(
        (log) =>
          log.mixId === mix.id &&
          log.status === "taken" &&
          !log.voidedAt &&
          log.amount &&
          isPeptideUnit(log.unit),
      )
      .reduce(
        (sum, log) => sum + amountToMg(log.amount!, log.unit as "mg" | "mcg"),
        0,
      );
    return Math.max(0, mix.vialMg - used);
  }
}
