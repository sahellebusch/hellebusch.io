import { randomUUID } from "node:crypto";
import {
  describe,
  reminderLabels,
  type Cycle,
  type Input,
  type Preview,
} from "@house/contract";
import type { MemberStateAggregate } from "../aggregates/member-state.aggregate";
import { MemberRuleViolationError } from "../errors/member-state.error";
import { CalendarDomainService } from "./calendar.service";

export interface StagedConfigurationChange {
  readonly nextAggregate: MemberStateAggregate;
  readonly title: string;
  readonly changes: Preview["changes"];
}

export class MemberConfigurationDomainService {
  private readonly calendar = new CalendarDomainService();

  previewPreferences(
    aggregate: MemberStateAggregate,
    input: Input<"updatePreferences">,
  ): StagedConfigurationChange {
    const data = aggregate.data;
    const changes = this.applyFieldPatch(data.preferences, input, {
      displayName: "Display name",
      timeZone: "Time zone",
      clock: "Clock",
    });
    return this.buildChange(aggregate, data, "Personal preferences", changes);
  }

  previewReminders(
    aggregate: MemberStateAggregate,
    input: Input<"updateReminders">,
  ): StagedConfigurationChange {
    const data = aggregate.data;
    const changes = this.applyFieldPatch(data.reminders, input, reminderLabels);
    return this.buildChange(aggregate, data, "Reminder settings", changes);
  }

  previewSaveCycle(
    aggregate: MemberStateAggregate,
    input: Input<"saveCycle">,
    at = new Date(),
  ): StagedConfigurationChange {
    const data = aggregate.data;
    const { cycles, preferences } = data;
    const index = this.findCycleIndex(cycles, input.name);
    const old = index < 0 ? undefined : cycles[index];
    if (!old && !input.times) {
      throw new MemberRuleViolationError(
        "I need a time for a new schedule. Try “Schedule Morning daily at 8 am”.",
      );
    }

    const today = this.calendar.localDate(preferences.timeZone, at);
    const next: Cycle = {
      start: today,
      end: null,
      window: null,
      pattern: "daily",
      times: [],
      ...old,
      ...this.definedProperties(input),
      name: old?.name ?? input.name,
    };

    if (
      next.item &&
      !data.items.some(
        (item) => item.name.toLowerCase() === next.item!.toLowerCase(),
      )
    ) {
      throw new MemberRuleViolationError(
        "Save that peptide item first, then attach it to the cycle.",
      );
    }

    if (old) cycles[index] = next;
    else cycles.push(next);

    const format = (cycle: Cycle) =>
      describe(cycle, preferences.clock).join(" · ");
    return this.buildChange(
      aggregate,
      data,
      old ? "Update schedule" : "Create schedule",
      [
        {
          label: `${next.name} · ${preferences.timeZone}`,
          before: old ? format(old) : "Not scheduled",
          after: format(next),
        },
      ],
    );
  }

  previewEndCycle(
    aggregate: MemberStateAggregate,
    input: Input<"endCycle">,
  ): StagedConfigurationChange {
    const data = aggregate.data;
    const { cycles, preferences } = data;
    const index = this.findCycleIndex(cycles, input.name);
    if (index < 0) {
      throw new MemberRuleViolationError(
        "I couldn’t find that schedule. Try “Show my schedules”.",
      );
    }
    const [old] = cycles.splice(index, 1);
    return this.buildChange(aggregate, data, "End schedule", [
      {
        label: old.name,
        before: describe(old, preferences.clock).join(" · "),
        after: "Removed",
      },
    ]);
  }

  previewSaveItem(
    aggregate: MemberStateAggregate,
    input: Input<"saveItem">,
  ): StagedConfigurationChange {
    const data = aggregate.data;
    const items = data.items;
    const index = items.findIndex(
      (item) => item.name.toLowerCase() === input.name.toLowerCase(),
    );
    const old = index < 0 ? undefined : items[index];
    const next = {
      id: old?.id ?? randomUUID(),
      kind: "peptide" as const,
      name: old?.name ?? input.name,
      defaultAmount: input.defaultAmount,
      unit: input.unit,
      notes: input.notes ?? old?.notes ?? "",
    };
    if (old) items[index] = next;
    else items.push(next);

    const format = (item: typeof next) =>
      `${item.defaultAmount} ${item.unit}${item.notes ? ` · ${item.notes}` : ""}`;
    return this.buildChange(
      aggregate,
      data,
      old ? "Update peptide" : "Add peptide",
      [
        {
          label: next.name,
          before: old ? format(old) : "Not saved",
          after: format(next),
        },
      ],
    );
  }

  previewSaveMix(
    aggregate: MemberStateAggregate,
    input: Input<"saveMix">,
    at = new Date(),
  ): StagedConfigurationChange {
    const data = aggregate.data;
    const item = data.items.find(
      (row) => row.name.toLowerCase() === input.item.toLowerCase(),
    );
    if (!item) {
      throw new MemberRuleViolationError(
        "Save that peptide item first, then save a mix.",
      );
    }

    const next = {
      id: randomUUID(),
      itemId: item.id,
      vialMg: input.vialMg,
      diluentMl: input.diluentMl,
      mixedAt: this.calendar.localStamp(data.preferences.timeZone, at),
      beyondUseOn: input.beyondUseOn ?? null,
      depletedAt: null,
    };
    data.mixes.push(next);

    return this.buildChange(aggregate, data, "Save mix", [
      {
        label: item.name,
        before: "No new mix",
        after: `${next.vialMg} mg in ${next.diluentMl} ml${
          next.beyondUseOn ? ` · beyond-use ${next.beyondUseOn}` : ""
        }`,
      },
    ]);
  }

  private buildChange(
    aggregate: MemberStateAggregate,
    nextData: unknown,
    title: string,
    rawChanges: Array<{ label: string; before: string; after: string }>,
  ): StagedConfigurationChange {
    const nextAggregate = aggregate.replaceData(nextData);
    const changes = rawChanges.filter((field) => field.before !== field.after);
    if (!changes.length) {
      throw new MemberRuleViolationError(
        "That matches your current settings. Nothing changed.",
      );
    }
    return {
      nextAggregate,
      title,
      changes: changes as Preview["changes"],
    };
  }

  private findCycleIndex(cycles: Cycle[], name: string): number {
    const target = name.toLowerCase();
    return cycles.findIndex((cycle) => cycle.name.toLowerCase() === target);
  }

  private applyFieldPatch<T extends Record<string, string | boolean>>(
    current: T,
    patch: Partial<T>,
    labels: Record<keyof T, string>,
  ): Array<{ label: string; before: string; after: string }> {
    const format = (value: string | boolean) =>
      typeof value === "boolean" ? (value ? "On" : "Off") : value;
    const entries = (
      Object.entries(patch) as Array<[keyof T, T[keyof T] | undefined]>
    ).filter(([, value]) => value !== undefined);
    const changes = entries.map(([key, value]) => ({
      label: labels[key],
      before: format(current[key]),
      after: format(value!),
    }));
    for (const [key, value] of entries) {
      current[key] = value!;
    }
    return changes;
  }

  private definedProperties<T extends object>(input: T): Partial<T> {
    return Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as Partial<T>;
  }
}
