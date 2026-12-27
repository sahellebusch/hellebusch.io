import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ORPCError } from "@orpc/nest";
import {
  amountToMg,
  calculateDilution,
  type DilutionInput,
  type HistoryEvent,
  type Occurrence,
  type Settings,
  type Today,
} from "@house/contract";
import type { Session } from "./domains/identity/domain/entities/session.entity";
import {
  addDays,
  cycleDay,
  daysBetween,
  daysRemaining,
  dueOn,
  itemForCycle,
  localDate,
  localStamp,
} from "./calendar";
import { Store } from "./store";

type Snapshot = Awaited<ReturnType<Store["read"]>>;
const bad = (message: string) => new ORPCError("BAD_REQUEST", { message });

@Injectable()
export class RegimenService {
  private syncQueues = new Map<number, Promise<Snapshot>>();

  constructor(@Inject(Store) private store: Store) {}

  calculateDilution(_session: Session, input: DilutionInput) {
    return calculateDilution(input);
  }

  async listItems(session: Session) {
    return { items: (await this.store.read(session.seat)).data.items };
  }

  async listMixes(session: Session) {
    return { items: (await this.store.read(session.seat)).data.mixes };
  }

  async listCycles(session: Session) {
    return { items: (await this.store.read(session.seat)).data.cycles };
  }

  async getToday(session: Session): Promise<Today> {
    const snapshot = await this.sync(session);
    return this.todayView(snapshot.data);
  }

  async listHistory(
    session: Session,
    input: {
      kind: "peptide";
      itemId?: string;
      from?: string;
      to?: string;
      cursor?: string;
      limit?: number;
    },
  ) {
    const snapshot = await this.sync(session);
    const limit = input.limit ?? 40;
    const start = input.cursor ? Number(input.cursor) : 0;
    const rows = snapshot.data.history
      .filter((event) => {
        const day = event.at.slice(0, 10);
        if (input.from && day < input.from) return false;
        if (input.to && day > input.to) return false;
        if (
          input.itemId &&
          !event.summary
            .toLowerCase()
            .includes(
              snapshot.data.items
                .find((item) => item.id === input.itemId)
                ?.name.toLowerCase() ?? "___",
            )
        )
          return false;
        return true;
      })
      .slice()
      .reverse();
    const items = rows.slice(start, start + limit);
    const next = start + limit;
    return next < rows.length ? { items, nextCursor: String(next) } : { items };
  }

  async logDose(
    session: Session,
    input: {
      itemId: string;
      occurrenceId?: string;
      mixId?: string;
      amount?: number;
      unit?: "mg" | "mcg";
      note?: string;
    },
  ) {
    const snapshot = await this.sync(session);
    const data = snapshot.data;
    const item = data.items.find((row) => row.id === input.itemId);
    if (!item) throw bad("That peptide item was not found.");
    const occurrence = input.occurrenceId
      ? data.occurrences.find((row) => row.id === input.occurrenceId)
      : data.occurrences.find(
          (row) =>
            row.itemId === item.id &&
            row.dueOn === localDate(data.preferences.timeZone) &&
            row.status === "due",
        );
    if (input.occurrenceId && !occurrence)
      throw bad("That scheduled dose was not found.");
    if (occurrence && occurrence.status !== "due")
      throw bad("That dose is already logged.");
    const mix = input.mixId
      ? data.mixes.find((row) => row.id === input.mixId)
      : activeMix(data, item.id);
    if (input.mixId && (!mix || mix.itemId !== item.id))
      throw bad("That mix does not belong to this item.");
    const amount = input.amount ?? occurrence?.amount ?? item.defaultAmount;
    const unit = input.unit ?? occurrence?.unit ?? item.unit;
    const loggedAt = localStamp(data.preferences.timeZone);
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
    if (mix) depleteIfEmpty(data, mix.id);
    pushHistory(
      data,
      "taken",
      `Logged ${item.name} ${amount} ${unit}`,
      loggedAt,
    );
    await this.store.commit(session.seat, snapshot.revision, data);
    return this.todayView((await this.store.read(session.seat)).data);
  }

  async skipDose(
    session: Session,
    input: { occurrenceId: string; reason?: string },
  ) {
    const snapshot = await this.sync(session);
    const data = snapshot.data;
    const occurrence = data.occurrences.find(
      (row) => row.id === input.occurrenceId,
    );
    if (!occurrence) throw bad("That scheduled dose was not found.");
    if (occurrence.status !== "due") throw bad("That dose is already logged.");
    const item = data.items.find((row) => row.id === occurrence.itemId);
    if (!item) throw bad("Save a peptide item for this cycle before skipping.");
    const loggedAt = localStamp(data.preferences.timeZone);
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
    pushHistory(
      data,
      "skipped",
      `Skipped ${item?.name ?? occurrence.cycleName}`,
      loggedAt,
    );
    await this.store.commit(session.seat, snapshot.revision, data);
    return this.todayView((await this.store.read(session.seat)).data);
  }

  async correctLog(
    session: Session,
    input: {
      logId: string;
      void?: boolean;
      amount?: number;
      unit?: "mg" | "mcg";
    },
  ) {
    const snapshot = await this.sync(session);
    const data = snapshot.data;
    const original = data.logs.find((row) => row.id === input.logId);
    if (!original || original.voidedAt) throw bad("That log was not found.");
    const loggedAt = localStamp(data.preferences.timeZone);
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
        if (occurrence)
          occurrence.status = original.status === "taken" ? "done" : "skipped";
      }
    }
    pushHistory(
      data,
      input.void ? "voided" : "corrected",
      input.void ? "Voided a dose log" : "Corrected a dose log",
      loggedAt,
    );
    await this.store.commit(session.seat, snapshot.revision, data);
    return this.listHistory(session, { kind: "peptide" });
  }

  sync(session: Session): Promise<Snapshot> {
    return this.syncSeat(session.seat);
  }

  syncSeat(seat: number): Promise<Snapshot> {
    const previous = this.syncQueues.get(seat) ?? Promise.resolve(undefined);
    const run = previous.catch(() => undefined).then(() => this.runSync(seat));
    this.syncQueues.set(seat, run);
    return run.finally(() => {
      if (this.syncQueues.get(seat) === run) this.syncQueues.delete(seat);
    });
  }

  private async runSync(seat: number): Promise<Snapshot> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const snapshot = await this.store.read(seat);
      const data = snapshot.data;
      const today = localDate(data.preferences.timeZone);
      let changed = false;
      for (const occurrence of data.occurrences) {
        if (occurrence.status === "due" && occurrence.dueOn < today) {
          occurrence.status = "missed";
          pushHistory(
            data,
            "missed",
            `Missed ${occurrence.cycleName} on ${occurrence.dueOn}`,
            localStamp(data.preferences.timeZone),
          );
          changed = true;
        }
      }
      for (const cycle of data.cycles) {
        const item = itemForCycle(data, cycle);
        let day = cycle.start;
        const earliest = addDays(today, -90);
        if (day < earliest) day = earliest;
        for (; day <= today; day = addDays(day, 1)) {
          if (!dueOn(cycle, day)) continue;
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
            if (day < today)
              pushHistory(
                data,
                "missed",
                `Missed ${cycle.name} on ${day}`,
                localStamp(data.preferences.timeZone),
              );
            changed = true;
          }
        }
      }
      if (!changed) return snapshot;
      try {
        await this.store.commit(seat, snapshot.revision, data);
        return this.store.read(seat);
      } catch (error) {
        if (
          error instanceof ORPCError &&
          error.code === "CONFLICT" &&
          attempt < 2
        ) {
          continue;
        }
        throw error;
      }
    }
    return this.store.read(seat);
  }

  todayView(data: Settings): Today {
    const date = localDate(data.preferences.timeZone);
    const doses = data.occurrences
      .filter((row) => row.dueOn === date)
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((occurrence) => describeDose(data, occurrence));
    const banners = data.cycles.flatMap((cycle) => {
      const phase = cycleDay(cycle, date);
      if (phase === "off" || phase === "ending" || phase === "ended")
        return [
          {
            cycleName: cycle.name,
            message:
              phase === "ending"
                ? `${cycle.name} ends its on window today. Turn the cycle off when you are ready.`
                : `${cycle.name} is in an off period. Turn the cycle off to stop new doses.`,
          },
        ];
      return [];
    });
    return {
      date,
      doses,
      banners,
      cycles: data.cycles.map((cycle) => ({
        name: cycle.name,
        status: cycleDay(cycle, date),
        daysRemaining: daysRemaining(cycle, date),
      })),
      mixes: data.mixes
        .filter((mix) => !mix.depletedAt)
        .map((mix) => {
          const item = data.items.find((row) => row.id === mix.itemId);
          const remainingMg = remaining(data, mix.id);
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
              daysBetween(mix.mixedAt.slice(0, 10), date),
            ),
            beyondUseOn: mix.beyondUseOn,
            low: remainingDoses !== null && remainingDoses <= 3,
          };
        }),
      streak: peptideStreak(data),
    };
  }
}

export function peptideStreak(data: Settings) {
  const today = localDate(data.preferences.timeZone);
  const dates = [...new Set(data.occurrences.map((row) => row.dueOn))].sort();
  if (!dates.length) return { current: 0, longest: 0 };
  let current = 0;
  let longest = 0;
  let run = 0;
  for (let day = dates[0]; day <= today; day = addDays(day, 1)) {
    const due = data.occurrences.filter((row) => row.dueOn === day);
    if (!due.length) continue;
    const complete = due.every((row) => row.status === "done");
    const broken = due.some(
      (row) => row.status === "skipped" || row.status === "missed",
    );
    if (day === today && !complete && !broken) break;
    if (complete) {
      run += 1;
      longest = Math.max(longest, run);
      current = run;
    } else if (broken) {
      run = 0;
      current = 0;
    }
  }
  return { current, longest };
}

function describeDose(data: Settings, occurrence: Occurrence) {
  const item = data.items.find((row) => row.id === occurrence.itemId);
  const mix = occurrence.itemId
    ? activeMix(data, occurrence.itemId)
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

function activeMix(data: Settings, itemId: string) {
  return data.mixes
    .filter((mix) => mix.itemId === itemId && !mix.depletedAt)
    .sort((a, b) => b.mixedAt.localeCompare(a.mixedAt))[0];
}

function remaining(data: Settings, mixId: string) {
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

function depleteIfEmpty(data: Settings, mixId: string) {
  const mix = data.mixes.find((row) => row.id === mixId);
  if (mix && remaining(data, mixId) <= 0)
    mix.depletedAt = localStamp(data.preferences.timeZone);
}

export function pushHistory(
  data: Settings,
  kind: HistoryEvent["kind"],
  summary: string,
  at: string,
) {
  data.history.push({ id: randomUUID(), at, kind, summary });
}

export function recordSettingsHistory(
  before: Settings,
  after: Settings,
  timeZone: string,
) {
  const at = localStamp(timeZone);
  for (const item of after.items) {
    if (!before.items.some((row) => row.id === item.id))
      pushHistory(after, "item", `Saved peptide ${item.name}`, at);
  }
  for (const mix of after.mixes) {
    if (!before.mixes.some((row) => row.id === mix.id)) {
      const item = after.items.find((row) => row.id === mix.itemId);
      pushHistory(
        after,
        "mix",
        `Saved mix for ${item?.name ?? "peptide"}: ${mix.vialMg} mg in ${mix.diluentMl} ml`,
        at,
      );
    }
  }
  for (const cycle of after.cycles) {
    const previous = before.cycles.find((row) => row.name === cycle.name);
    if (!previous)
      pushHistory(after, "cycle", `Started cycle ${cycle.name}`, at);
    else if (JSON.stringify(previous) !== JSON.stringify(cycle))
      pushHistory(after, "cycle", `Updated cycle ${cycle.name}`, at);
  }
  for (const cycle of before.cycles) {
    if (!after.cycles.some((row) => row.name === cycle.name))
      pushHistory(after, "cycleOff", `Turned off cycle ${cycle.name}`, at);
  }
}
