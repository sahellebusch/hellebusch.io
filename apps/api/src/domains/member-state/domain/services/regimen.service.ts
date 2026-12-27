import { randomUUID } from "node:crypto";
import {
  amountToMg,
  calculateDilution,
  type Mix,
  type Occurrence,
  type Settings,
  type Today,
} from "@house/contract";
import type { MemberStateAggregate } from "../aggregates/member-state.aggregate";
import { MemberRuleViolationError } from "../errors/member-state.error";
import { CalendarDomainService } from "./calendar.service";
import { HistoryDomainService } from "./history.service";
import { StreakDomainService } from "./streak.service";

export interface LogDoseParams {
  readonly itemId: string;
  readonly occurrenceId?: string;
  readonly mixId?: string;
  readonly amount?: number;
  readonly unit?: "mg" | "mcg";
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
  readonly unit?: "mg" | "mcg";
}

export class RegimenDomainService {
  private readonly calendar = new CalendarDomainService();
  private readonly history = new HistoryDomainService();
  private readonly streaks = new StreakDomainService();

  reconcileOccurrences(
    aggregate: MemberStateAggregate,
    at = new Date(),
  ): { changed: boolean; nextAggregate: MemberStateAggregate } {
    const data = aggregate.data;
    const today = this.calendar.localDate(data.preferences.timeZone, at);
    let changed = false;

    for (const occurrence of data.occurrences) {
      if (occurrence.status === "due" && occurrence.dueOn < today) {
        occurrence.status = "missed";
        data.history.push(
          this.history.createEvent(
            "missed",
            `Missed ${occurrence.cycleName} on ${occurrence.dueOn}`,
            this.calendar.localStamp(data.preferences.timeZone, at),
          ),
        );
        changed = true;
      }
    }

    for (const cycle of data.cycles) {
      const item = this.calendar.itemForCycle(data, cycle);
      let day = cycle.start;
      const earliest = this.calendar.addDays(today, -90);
      if (day < earliest) day = earliest;

      for (; day <= today; day = this.calendar.addDays(day, 1)) {
        if (!this.calendar.dueOn(cycle, day)) continue;
        for (const time of cycle.times) {
          const exists = data.occurrences.some(
            (row) =>
              row.cycleName === cycle.name &&
              row.dueOn === day &&
              row.time === time,
          );
          if (exists) continue;
          data.occurrences.push({
            id: randomUUID(),
            cycleName: cycle.name,
            itemId: item?.id ?? null,
            dueOn: day,
            time,
            amount: cycle.dose ?? item?.defaultAmount ?? null,
            unit: cycle.unit ?? item?.unit ?? null,
            status: day < today ? "missed" : "due",
          });
          if (day < today) {
            data.history.push(
              this.history.createEvent(
                "missed",
                `Missed ${cycle.name} on ${day}`,
                this.calendar.localStamp(data.preferences.timeZone, at),
              ),
            );
          }
          changed = true;
        }
      }
    }

    if (!changed) {
      return { changed: false, nextAggregate: aggregate };
    }
    return { changed: true, nextAggregate: aggregate.replaceData(data) };
  }

  logDose(
    aggregate: MemberStateAggregate,
    input: LogDoseParams,
    at = new Date(),
  ): MemberStateAggregate {
    const data = aggregate.data;
    const item = data.items.find((row) => row.id === input.itemId);
    if (!item) {
      throw new MemberRuleViolationError("That peptide item was not found.");
    }

    const today = this.calendar.localDate(data.preferences.timeZone, at);
    const occurrence = input.occurrenceId
      ? data.occurrences.find((row) => row.id === input.occurrenceId)
      : data.occurrences.find(
          (row) =>
            row.itemId === item.id &&
            row.dueOn === today &&
            row.status === "due",
        );

    if (input.occurrenceId && !occurrence) {
      throw new MemberRuleViolationError("That scheduled dose was not found.");
    }
    if (occurrence && occurrence.status !== "due") {
      throw new MemberRuleViolationError("That dose is already logged.");
    }

    const mix = input.mixId
      ? data.mixes.find((row) => row.id === input.mixId)
      : this.activeMix(data, item.id);
    if (input.mixId && (!mix || mix.itemId !== item.id)) {
      throw new MemberRuleViolationError(
        "That mix does not belong to this item.",
      );
    }

    const amount = input.amount ?? occurrence?.amount ?? item.defaultAmount;
    const unit = input.unit ?? occurrence?.unit ?? item.unit;
    const loggedAt = this.calendar.localStamp(data.preferences.timeZone, at);

    data.logs.push({
      id: randomUUID(),
      itemId: item.id,
      mixId: mix?.id ?? null,
      cycleName: occurrence?.cycleName ?? null,
      occurrenceId: occurrence?.id ?? null,
      status: "taken",
      amount,
      unit,
      loggedAt,
      note: input.note ?? "",
      correctsLogId: null,
      voidedAt: null,
    });

    if (occurrence) occurrence.status = "done";
    if (mix) this.depleteIfEmpty(data, mix.id, at);
    data.history.push(
      this.history.createEvent(
        "taken",
        `Logged ${item.name} ${amount} ${unit}`,
        loggedAt,
      ),
    );

    return aggregate.replaceData(data);
  }

  skipDose(
    aggregate: MemberStateAggregate,
    input: SkipDoseParams,
    at = new Date(),
  ): MemberStateAggregate {
    const data = aggregate.data;
    const occurrence = data.occurrences.find(
      (row) => row.id === input.occurrenceId,
    );
    if (!occurrence) {
      throw new MemberRuleViolationError("That scheduled dose was not found.");
    }
    if (occurrence.status !== "due") {
      throw new MemberRuleViolationError("That dose is already logged.");
    }

    const item = data.items.find((row) => row.id === occurrence.itemId);
    if (!item) {
      throw new MemberRuleViolationError(
        "Save a peptide item for this cycle before skipping.",
      );
    }

    const loggedAt = this.calendar.localStamp(data.preferences.timeZone, at);
    data.logs.push({
      id: randomUUID(),
      itemId: item.id,
      mixId: null,
      cycleName: occurrence.cycleName,
      occurrenceId: occurrence.id,
      status: "skipped",
      amount: occurrence.amount,
      unit: occurrence.unit,
      loggedAt,
      note: input.reason ?? "",
      correctsLogId: null,
      voidedAt: null,
    });

    occurrence.status = "skipped";
    data.history.push(
      this.history.createEvent(
        "skipped",
        `Skipped ${item.name ?? occurrence.cycleName}`,
        loggedAt,
      ),
    );

    return aggregate.replaceData(data);
  }

  correctLog(
    aggregate: MemberStateAggregate,
    input: CorrectLogParams,
    at = new Date(),
  ): MemberStateAggregate {
    const data = aggregate.data;
    const original = data.logs.find((row) => row.id === input.logId);
    if (!original || original.voidedAt) {
      throw new MemberRuleViolationError("That log was not found.");
    }

    const loggedAt = this.calendar.localStamp(data.preferences.timeZone, at);
    original.voidedAt = loggedAt;
    if (original.occurrenceId) {
      const occurrence = data.occurrences.find(
        (row) => row.id === original.occurrenceId,
      );
      if (occurrence) occurrence.status = "due";
    }

    if (!input.void) {
      data.logs.push({
        ...original,
        id: randomUUID(),
        amount: input.amount ?? original.amount,
        unit: input.unit ?? original.unit,
        loggedAt,
        correctsLogId: original.id,
        voidedAt: null,
      });
      if (original.occurrenceId) {
        const occurrence = data.occurrences.find(
          (row) => row.id === original.occurrenceId,
        );
        if (occurrence) {
          occurrence.status = original.status === "taken" ? "done" : "skipped";
        }
      }
    }

    data.history.push(
      this.history.createEvent(
        input.void ? "voided" : "corrected",
        input.void ? "Voided a dose log" : "Corrected a dose log",
        loggedAt,
      ),
    );

    return aggregate.replaceData(data);
  }

  buildTodayView(data: Settings, at = new Date()): Today {
    const date = this.calendar.localDate(data.preferences.timeZone, at);
    const doses = data.occurrences
      .filter((row) => row.dueOn === date)
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((occurrence) => this.describeDose(data, occurrence));

    const banners = data.cycles.flatMap((cycle) => {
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
      cycles: data.cycles.map((cycle) => ({
        name: cycle.name,
        status: this.calendar.cycleDay(cycle, date),
        daysRemaining: this.calendar.daysRemaining(cycle, date),
      })),
      mixes: data.mixes
        .filter((mix) => !mix.depletedAt)
        .map((mix) => {
          const item = data.items.find((row) => row.id === mix.itemId);
          const remainingMg = this.remainingMg(data, mix.id);
          const doseMg = item && amountToMg(item.defaultAmount, item.unit);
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
        }),
      streak: this.streaks.calculatePeptideStreak(data, at),
    };
  }

  private describeDose(data: Settings, occurrence: Occurrence) {
    const item = data.items.find((row) => row.id === occurrence.itemId);
    const mix = occurrence.itemId
      ? this.activeMix(data, occurrence.itemId)
      : undefined;
    let drawUnits: number | null = null;
    let drawMl: number | null = null;
    if (mix && occurrence.amount && occurrence.unit) {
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

  private activeMix(data: Settings, itemId: string): Mix | undefined {
    return data.mixes
      .filter((mix) => mix.itemId === itemId && !mix.depletedAt)
      .sort((a, b) => b.mixedAt.localeCompare(a.mixedAt))[0];
  }

  private remainingMg(data: Settings, mixId: string): number {
    const mix = data.mixes.find((row) => row.id === mixId);
    if (!mix) return 0;
    const used = data.logs
      .filter(
        (log) =>
          log.mixId === mixId &&
          log.status === "taken" &&
          !log.voidedAt &&
          log.amount &&
          log.unit,
      )
      .reduce((sum, log) => sum + amountToMg(log.amount!, log.unit!), 0);
    return Math.max(0, mix.vialMg - used);
  }

  private depleteIfEmpty(data: Settings, mixId: string, at: Date): void {
    const mix = data.mixes.find((row) => row.id === mixId);
    if (mix && this.remainingMg(data, mixId) <= 0) {
      mix.depletedAt = this.calendar.localStamp(data.preferences.timeZone, at);
    }
  }
}
