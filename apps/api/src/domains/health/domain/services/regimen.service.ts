import { createUlid } from "../../../../shared/ddd/ulid";
import type { HealthCycleEntity } from "../entities/health-cycle.entity";
import type { HealthHistoryRecord } from "../entities/health-history.entity";
import type { HealthItemEntity } from "../entities/health-item.entity";
import type { HealthMixEntity } from "../entities/health-mix.entity";
import { HealthRuleViolationError } from "../errors/health.error";
import {
  calculateDomainDilution,
  type DomainDoseUnit,
  type DomainOccurrenceStatus,
  type DomainRegimenKind,
  type DomainRegimenUnit,
  type DomainTodayView,
  domainAmountToMg,
  type HealthDoseLogRecord,
  type HealthOccurrenceRecord,
} from "../types/health.types";
import { CalendarDomainService } from "./calendar.service";
import { StreakDomainService } from "./streak.service";

export interface LogDoseParams {
  readonly itemId: string;
  readonly occurrenceId?: string;
  readonly mixId?: string;
  readonly amount?: number;
  readonly unit?: DomainRegimenUnit;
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
  readonly unit?: DomainRegimenUnit;
}

export interface ReconciliationPlan {
  readonly markMissedIds: ReadonlyArray<{
    readonly id: string;
    readonly kind: DomainRegimenKind;
    readonly cycleName: string;
    readonly dueOn: string;
    readonly itemId: string | null;
  }>;
  readonly newOccurrences: readonly HealthOccurrenceRecord[];
  readonly stamp: string;
}

export interface LogDosePlan {
  readonly log: HealthDoseLogRecord;
  readonly kind: DomainRegimenKind;
  readonly occurrenceIdToComplete: string | null;
  readonly depletedMix: {
    readonly id: string;
    readonly depletedAt: string;
  } | null;
  readonly history: HealthHistoryRecord;
}

export interface SkipDosePlan {
  readonly log: HealthDoseLogRecord;
  readonly kind: DomainRegimenKind;
  readonly occurrenceIdToSkip: string;
  readonly history: HealthHistoryRecord;
}

export interface CorrectLogPlan {
  readonly voidedLogId: string;
  readonly voidedAt: string;
  readonly kind: DomainRegimenKind;
  readonly replacementLog: HealthDoseLogRecord | null;
  readonly occurrenceTransition: {
    readonly id: string;
    readonly status: DomainOccurrenceStatus;
  } | null;
  readonly depletedMix: {
    readonly id: string;
    readonly depletedAt: string;
  } | null;
  readonly history: HealthHistoryRecord;
}

function isPeptideUnit(
  unit: DomainRegimenUnit | null | undefined,
): unit is DomainDoseUnit {
  return unit === "mg" || unit === "mcg";
}

export class RegimenDomainService {
  private readonly calendar = new CalendarDomainService();
  private readonly streaks = new StreakDomainService();

  planReconciliation(params: {
    cycles: readonly HealthCycleEntity[];
    items: readonly HealthItemEntity[];
    existingOccurrences: readonly HealthOccurrenceRecord[];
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
    const newOccurrences: HealthOccurrenceRecord[] = [];
    const earliest = this.calendar.addDays(today, -90);

    for (const cycleEntity of cycles) {
      const cycle = cycleEntity.schedule;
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
            id: createUlid(),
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
    items: readonly HealthItemEntity[];
    mixes: readonly HealthMixEntity[];
    logs: readonly HealthDoseLogRecord[];
    occurrences: readonly HealthOccurrenceRecord[];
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
      const expectedKind: DomainRegimenKind = expectedOccurrence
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
          : this.activeMix(mixes, item.id, logs, today)
        : undefined;
    if (input.mixId && (!mix || mix.itemId !== item.id)) {
      throw new HealthRuleViolationError(
        "That mix does not belong to this item.",
      );
    }

    const amount = input.amount ?? occurrence?.amount ?? item.defaultAmount;
    const unit = input.unit ?? occurrence?.unit ?? item.unit;

    const log: HealthDoseLogRecord = {
      id: createUlid(),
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
        id: createUlid(),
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
    items: readonly HealthItemEntity[];
    occurrences: readonly HealthOccurrenceRecord[];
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

    const log: HealthDoseLogRecord = {
      id: createUlid(),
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
        id: createUlid(),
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
    items: readonly HealthItemEntity[];
    mixes: readonly HealthMixEntity[];
    logs: readonly HealthDoseLogRecord[];
    occurrences: readonly HealthOccurrenceRecord[];
    input: CorrectLogParams;
    stamp: string;
  }): CorrectLogPlan {
    const { seat, items, mixes, logs, occurrences, input, stamp } = params;
    const original = logs.find((row) => row.id === input.logId);
    if (!original || original.voidedAt) {
      throw new HealthRuleViolationError("That log was not found.");
    }
    const item = items.find((row) => row.id === original.itemId);
    const kind: DomainRegimenKind = item?.kind ?? "peptide";
    if (
      !input.void &&
      kind === "peptide" &&
      input.unit &&
      !isPeptideUnit(input.unit)
    ) {
      throw new HealthRuleViolationError("Peptide amounts use mg or mcg.");
    }

    const replacementLog: HealthDoseLogRecord | null = input.void
      ? null
      : {
          ...original,
          id: createUlid(),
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
              : "skipped") as DomainOccurrenceStatus,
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
        id: createUlid(),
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
    kind: DomainRegimenKind;
    date: string;
    cycles: readonly HealthCycleEntity[];
    items: readonly HealthItemEntity[];
    mixes: readonly HealthMixEntity[];
    logs: readonly HealthDoseLogRecord[];
    occurrences: readonly HealthOccurrenceRecord[];
  }): DomainTodayView {
    const { kind, date, cycles, items, mixes, logs, occurrences } = params;

    const matchingOccurrences = occurrences.filter((row) => row.kind === kind);
    const doses = matchingOccurrences
      .filter((row) => row.dueOn === date)
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((occurrence) =>
        this.describeDose(items, mixes, logs, date, occurrence, kind),
      );

    const cyclesForKind = cycles
      .map((entity) => entity.schedule)
      .filter((cycle) => cycle.kind === kind);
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
              .filter(
                (mix) =>
                  !mix.depletedAt &&
                  this.remainingMg(mix, logs) > 0 &&
                  (!mix.beyondUseOn || mix.beyondUseOn >= date),
              )
              .map((mix) => {
                const item = items.find(
                  (row) => row.id === mix.itemId && row.kind === "peptide",
                );
                const remainingMg = this.remainingMg(mix, logs);
                const doseMg =
                  item && item.kind === "peptide" && isPeptideUnit(item.unit)
                    ? domainAmountToMg(item.defaultAmount, item.unit)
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
    items: readonly HealthItemEntity[],
    mixes: readonly HealthMixEntity[],
    logs: readonly HealthDoseLogRecord[],
    date: string,
    occurrence: HealthOccurrenceRecord,
    kind: DomainRegimenKind,
  ) {
    const item = items.find((row) => row.id === occurrence.itemId);
    const mix =
      kind === "peptide" && occurrence.itemId
        ? this.activeMix(mixes, occurrence.itemId, logs, date)
        : undefined;
    let drawUnits: number | null = null;
    let drawMl: number | null = null;
    if (mix && occurrence.amount && isPeptideUnit(occurrence.unit)) {
      const result = calculateDomainDilution({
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

  private activeMix(
    mixes: readonly HealthMixEntity[],
    itemId: string,
    logs: readonly HealthDoseLogRecord[],
    today: string,
  ): HealthMixEntity | undefined {
    return mixes
      .map((mix, index) => ({ mix, index }))
      .filter(
        ({ mix }) =>
          mix.itemId === itemId &&
          !mix.depletedAt &&
          this.remainingMg(mix, logs) > 0 &&
          (!mix.beyondUseOn || mix.beyondUseOn >= today),
      )
      .sort(
        (a, b) =>
          b.mix.mixedAt.localeCompare(a.mix.mixedAt) || b.index - a.index,
      )[0]?.mix;
  }

  private remainingMg(
    mix: { readonly id: string; readonly vialMg: number },
    logs: readonly HealthDoseLogRecord[],
  ): number {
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
        (sum, log) =>
          sum + domainAmountToMg(log.amount!, log.unit as DomainDoseUnit),
        0,
      );
    return Math.max(0, mix.vialMg - used);
  }
}
