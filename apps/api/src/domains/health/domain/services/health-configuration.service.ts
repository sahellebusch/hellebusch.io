import { randomUUID } from "node:crypto";
import {
  describe,
  type Cycle,
  type DoseUnit,
  type Input,
  type Item,
  type Mix,
  type Preferences,
  type Preview,
  type RegimenKind,
} from "@house/contract";
import {
  HealthCycleEntity,
  HealthItemEntity,
  HealthMixEntity,
} from "../entities/health-records.entity";
import { HealthRuleViolationError } from "../errors/health.error";
import { CalendarDomainService } from "./calendar.service";

export type StagedHealthPayload =
  | {
      readonly type: "saveItem";
      readonly item: Item;
      readonly isNew: boolean;
      readonly historySummary: string;
    }
  | {
      readonly type: "saveMix";
      readonly mix: Mix;
      readonly historySummary: string;
    }
  | {
      readonly type: "saveCycle";
      readonly id: string;
      readonly itemId: string | null;
      readonly cycle: Cycle;
      readonly isNew: boolean;
      readonly historySummary: string;
    }
  | {
      readonly type: "endCycle";
      readonly cycleId: string;
      readonly kind: RegimenKind;
      readonly cycleName: string;
      readonly itemId: string | null;
      readonly historySummary: string;
    };

export interface StagedHealthChange {
  readonly action: StagedHealthPayload["type"];
  readonly payload: StagedHealthPayload;
  readonly expectedRevision: number;
  readonly title: string;
  readonly changes: Preview["changes"];
}

export class HealthConfigurationDomainService {
  private readonly calendar = new CalendarDomainService();

  previewSaveItem(
    seat: number,
    existingItems: readonly HealthItemEntity[],
    input: Input<"saveItem">,
  ): StagedHealthChange {
    const kind: RegimenKind = input.kind ?? "peptide";
    if (kind === "peptide" && input.unit !== "mg" && input.unit !== "mcg") {
      throw new HealthRuleViolationError("Peptide amounts use mg or mcg.");
    }
    const old = existingItems.find(
      (row) =>
        row.kind === kind &&
        row.name.toLowerCase() === input.name.toLowerCase(),
    );
    const nextItem: Item =
      kind === "peptide"
        ? {
            id: old?.id ?? randomUUID(),
            kind: "peptide",
            name: old?.name ?? input.name,
            defaultAmount: input.defaultAmount,
            unit: input.unit as DoseUnit,
            notes: input.notes ?? old?.notes ?? "",
          }
        : {
            id: old?.id ?? randomUUID(),
            kind: "supplement",
            name: old?.name ?? input.name,
            defaultAmount: input.defaultAmount,
            unit: input.unit,
            notes: input.notes ?? old?.notes ?? "",
          };

    const validated = HealthItemEntity.create({
      seat,
      revision: old?.revision ?? 0,
      item: nextItem,
    }).toContract();

    const format = (item: Item) =>
      `${item.defaultAmount} ${item.unit}${item.notes ? ` · ${item.notes}` : ""}`;
    const before = old ? format(old.toContract()) : "Not saved";
    const after = format(validated);
    if (before === after) {
      throw new HealthRuleViolationError(
        "That matches your current settings. Nothing changed.",
      );
    }

    return {
      action: "saveItem",
      expectedRevision: old?.revision ?? 0,
      title: old ? `Update ${kind}` : `Add ${kind}`,
      changes: [{ label: validated.name, before, after }],
      payload: {
        type: "saveItem",
        item: validated,
        isNew: !old,
        historySummary: old
          ? `Updated ${kind} ${validated.name}`
          : `Saved ${kind} ${validated.name}`,
      },
    };
  }

  previewSaveMix(
    seat: number,
    existingItems: readonly HealthItemEntity[],
    input: Input<"saveMix">,
    timeZone: string,
    at = new Date(),
  ): StagedHealthChange {
    const item = existingItems.find(
      (row) =>
        row.kind === "peptide" &&
        row.name.toLowerCase() === input.item.toLowerCase(),
    );
    if (!item) {
      const supplement = existingItems.find(
        (row) =>
          row.kind === "supplement" &&
          row.name.toLowerCase() === input.item.toLowerCase(),
      );
      if (supplement) {
        throw new HealthRuleViolationError(
          "Mixes are only supported for peptide items.",
        );
      }
      throw new HealthRuleViolationError(
        "Save that peptide item first, then save a mix.",
      );
    }

    const mix = HealthMixEntity.create({
      seat,
      revision: 0,
      mix: {
        id: randomUUID(),
        itemId: item.id,
        vialMg: input.vialMg,
        diluentMl: input.diluentMl,
        mixedAt: this.calendar.localStamp(timeZone, at),
        beyondUseOn: input.beyondUseOn ?? null,
        depletedAt: null,
      },
    }).toContract();

    return {
      action: "saveMix",
      expectedRevision: 0,
      title: "Save mix",
      changes: [
        {
          label: item.name,
          before: "No new mix",
          after: `${mix.vialMg} mg in ${mix.diluentMl} ml${
            mix.beyondUseOn ? ` · beyond-use ${mix.beyondUseOn}` : ""
          }`,
        },
      ],
      payload: {
        type: "saveMix",
        mix,
        historySummary: `Saved mix for ${item.name}: ${mix.vialMg} mg in ${mix.diluentMl} ml`,
      },
    };
  }

  previewSaveCycle(
    seat: number,
    existingItems: readonly HealthItemEntity[],
    existingCycles: readonly HealthCycleEntity[],
    input: Input<"saveCycle">,
    preferences: Preferences,
    at = new Date(),
  ): StagedHealthChange {
    const kind: RegimenKind = input.kind ?? "peptide";
    const oldEntity = existingCycles.find(
      (row) =>
        row.kind === kind &&
        row.name.toLowerCase() === input.name.toLowerCase(),
    );
    const old = oldEntity?.toContract();
    if (!old && !input.times) {
      throw new HealthRuleViolationError(
        "I need a time for a new schedule. Try “Schedule Morning daily at 8 am”.",
      );
    }

    const today = this.calendar.localDate(preferences.timeZone, at);
    const candidate: Cycle = {
      start: today,
      end: null,
      window: null,
      pattern: "daily",
      times: [],
      ...old,
      ...this.definedProperties(input),
      kind,
      name: old?.name ?? input.name,
    };

    if (
      kind === "peptide" &&
      candidate.unit &&
      candidate.unit !== "mg" &&
      candidate.unit !== "mcg"
    ) {
      throw new HealthRuleViolationError("Peptide amounts use mg or mcg.");
    }

    const explicitItem = candidate.item
      ? existingItems.find(
          (row) =>
            row.kind === kind &&
            row.name.toLowerCase() === candidate.item!.toLowerCase(),
        )
      : undefined;
    if (candidate.item && !explicitItem) {
      throw new HealthRuleViolationError(
        `Save that ${kind} item first, then attach it to the cycle.`,
      );
    }
    const validatedEntity = HealthCycleEntity.create({
      id: oldEntity?.id ?? randomUUID(),
      seat,
      itemId: explicitItem?.id ?? null,
      revision: oldEntity?.revision ?? 0,
      cycle: candidate,
    });
    const validated = validatedEntity.toContract();

    const format = (cycle: Cycle) =>
      describe(cycle, preferences.clock).join(" · ");
    const before = old ? format(old) : "Not scheduled";
    const after = format(validated);
    if (before === after) {
      throw new HealthRuleViolationError(
        "That matches your current settings. Nothing changed.",
      );
    }

    return {
      action: "saveCycle",
      expectedRevision: oldEntity?.revision ?? 0,
      title: old ? "Update schedule" : "Create schedule",
      changes: [
        {
          label: `${validated.name} · ${preferences.timeZone}`,
          before,
          after,
        },
      ],
      payload: {
        type: "saveCycle",
        id: validatedEntity.id,
        itemId: validatedEntity.itemId,
        cycle: validated,
        isNew: !oldEntity,
        historySummary: old
          ? `Updated cycle ${validated.name}`
          : `Started cycle ${validated.name}`,
      },
    };
  }

  previewEndCycle(
    existingCycles: readonly HealthCycleEntity[],
    input: Input<"endCycle">,
    clock: Preferences["clock"],
  ): StagedHealthChange {
    const kind: RegimenKind = input.kind ?? "peptide";
    const oldEntity = existingCycles.find(
      (row) =>
        row.kind === kind &&
        row.name.toLowerCase() === input.name.toLowerCase(),
    );
    if (!oldEntity) {
      throw new HealthRuleViolationError(
        "I couldn’t find that schedule. Try “Show my schedules”.",
      );
    }
    const old = oldEntity.toContract();
    return {
      action: "endCycle",
      expectedRevision: oldEntity.revision,
      title: "End schedule",
      changes: [
        {
          label: old.name,
          before: describe(old, clock).join(" · "),
          after: "Removed",
        },
      ],
      payload: {
        type: "endCycle",
        cycleId: oldEntity.id,
        kind,
        cycleName: old.name,
        itemId: oldEntity.itemId,
        historySummary: `Turned off cycle ${old.name}`,
      },
    };
  }

  private definedProperties<T extends object>(input: T): Partial<T> {
    return Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as Partial<T>;
  }
}
