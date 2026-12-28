import type {
  Cycle,
  DoseLog,
  DoseUnit,
  HistoryPage,
  Item,
  Mix,
  Today,
} from "@house/contract";
import type { HealthCycleEntity } from "../../domain/entities/health-cycle.entity";
import type { HealthItemEntity } from "../../domain/entities/health-item.entity";
import type { HealthMixEntity } from "../../domain/entities/health-mix.entity";
import type {
  DomainTodayView,
  HealthDoseLogRecord,
  HealthHistoryPageRecord,
} from "../../domain/types/health.types";

export function toItemContract(entity: HealthItemEntity): Item {
  if (entity.kind === "peptide") {
    return {
      id: entity.id,
      kind: "peptide",
      name: entity.name,
      defaultAmount: entity.defaultAmount,
      unit: entity.unit as DoseUnit,
      notes: entity.notes,
    };
  }
  return {
    id: entity.id,
    kind: "supplement",
    name: entity.name,
    defaultAmount: entity.defaultAmount,
    unit: entity.unit,
    notes: entity.notes,
  };
}

export function toMixContract(entity: HealthMixEntity): Mix {
  return {
    id: entity.id,
    itemId: entity.itemId,
    vialMg: entity.vialMg,
    diluentMl: entity.diluentMl,
    mixedAt: entity.mixedAt,
    beyondUseOn: entity.beyondUseOn,
    depletedAt: entity.depletedAt,
  };
}

export function toCycleContract(entity: HealthCycleEntity): Cycle {
  const schedule = entity.schedule;
  return {
    kind: schedule.kind,
    name: schedule.name,
    times: [...schedule.times],
    pattern:
      schedule.pattern === "daily"
        ? "daily"
        : "every" in schedule.pattern
          ? { every: schedule.pattern.every }
          : { days: [...schedule.pattern.days] },
    start: schedule.start,
    end: schedule.end,
    window: schedule.window ? { ...schedule.window } : null,
    ...(schedule.item !== undefined ? { item: schedule.item } : {}),
    ...(schedule.dose !== undefined ? { dose: schedule.dose } : {}),
    ...(schedule.unit !== undefined ? { unit: schedule.unit } : {}),
  };
}

export function toDoseLogContract(record: HealthDoseLogRecord): DoseLog {
  return {
    id: record.id,
    itemId: record.itemId,
    mixId: record.mixId,
    cycleName: record.cycleName,
    occurrenceId: record.occurrenceId,
    status: record.status,
    amount: record.amount,
    unit: record.unit,
    loggedAt: record.loggedAt,
    note: record.note,
    correctsLogId: record.correctsLogId,
    voidedAt: record.voidedAt,
  };
}

export function toHistoryPageContract(
  page: HealthHistoryPageRecord,
): HistoryPage {
  return {
    items: page.items.map((item) => ({
      id: item.id,
      at: item.at,
      kind: item.kind,
      regimen: item.regimen,
      summary: item.summary,
    })),
    ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
  };
}

export function toTodayContract(view: DomainTodayView): Today {
  return {
    date: view.date,
    doses: view.doses.map((dose) => ({
      occurrence: {
        id: dose.occurrence.id,
        kind: dose.occurrence.kind,
        cycleName: dose.occurrence.cycleName,
        itemId: dose.occurrence.itemId,
        dueOn: dose.occurrence.dueOn,
        time: dose.occurrence.time,
        amount: dose.occurrence.amount,
        unit: dose.occurrence.unit,
        status: dose.occurrence.status,
      },
      itemName: dose.itemName,
      mixId: dose.mixId,
      mixLabel: dose.mixLabel,
      drawUnits: dose.drawUnits,
      drawMl: dose.drawMl,
    })),
    banners: view.banners.map((banner) => ({
      cycleName: banner.cycleName,
      message: banner.message,
    })),
    cycles: view.cycles.map((cycle) => ({
      name: cycle.name,
      status: cycle.status,
      daysRemaining: cycle.daysRemaining,
    })),
    mixes: view.mixes.map((mix) => ({
      id: mix.id,
      itemName: mix.itemName,
      remainingMg: mix.remainingMg,
      remainingDoses: mix.remainingDoses,
      daysSinceMixed: mix.daysSinceMixed,
      beyondUseOn: mix.beyondUseOn,
      low: mix.low,
    })),
    streak: {
      current: view.streak.current,
      longest: view.streak.longest,
    },
  };
}
