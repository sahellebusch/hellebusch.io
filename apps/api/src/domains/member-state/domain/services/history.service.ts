import { randomUUID } from "node:crypto";
import type { HistoryEvent, Settings } from "@house/contract";

export interface HistoryQueryFilter {
  readonly itemId?: string;
  readonly from?: string;
  readonly to?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

export class HistoryDomainService {
  createEvent(
    kind: HistoryEvent["kind"],
    summary: string,
    at: string,
  ): HistoryEvent {
    return {
      id: randomUUID(),
      at,
      kind,
      summary,
    };
  }

  recordConfigurationChanges(
    before: Settings,
    after: Settings,
    at: string,
  ): Settings {
    const next = structuredClone(after);

    for (const item of next.items) {
      if (!before.items.some((row) => row.id === item.id)) {
        next.history.push(
          this.createEvent("item", `Saved peptide ${item.name}`, at),
        );
      }
    }

    for (const mix of next.mixes) {
      if (!before.mixes.some((row) => row.id === mix.id)) {
        const item = next.items.find((row) => row.id === mix.itemId);
        next.history.push(
          this.createEvent(
            "mix",
            `Saved mix for ${item?.name ?? "peptide"}: ${mix.vialMg} mg in ${mix.diluentMl} ml`,
            at,
          ),
        );
      }
    }

    for (const cycle of next.cycles) {
      const previous = before.cycles.find((row) => row.name === cycle.name);
      if (!previous) {
        next.history.push(
          this.createEvent("cycle", `Started cycle ${cycle.name}`, at),
        );
      } else if (JSON.stringify(previous) !== JSON.stringify(cycle)) {
        next.history.push(
          this.createEvent("cycle", `Updated cycle ${cycle.name}`, at),
        );
      }
    }

    for (const cycle of before.cycles) {
      if (!next.cycles.some((row) => row.name === cycle.name)) {
        next.history.push(
          this.createEvent("cycleOff", `Turned off cycle ${cycle.name}`, at),
        );
      }
    }

    return next;
  }

  listPage(
    data: Settings,
    filter: HistoryQueryFilter,
  ): { items: HistoryEvent[]; nextCursor?: string } {
    const limit = filter.limit ?? 40;
    const start = filter.cursor ? Number(filter.cursor) : 0;
    const targetItemName = filter.itemId
      ? (data.items
          .find((item) => item.id === filter.itemId)
          ?.name.toLowerCase() ?? "___")
      : undefined;

    const rows = data.history
      .filter((event) => {
        const day = event.at.slice(0, 10);
        if (filter.from && day < filter.from) return false;
        if (filter.to && day > filter.to) return false;
        if (
          targetItemName &&
          !event.summary.toLowerCase().includes(targetItemName)
        ) {
          return false;
        }
        return true;
      })
      .slice()
      .reverse();

    const items = rows.slice(start, start + limit);
    const next = start + limit;
    return next < rows.length ? { items, nextCursor: String(next) } : { items };
  }
}
