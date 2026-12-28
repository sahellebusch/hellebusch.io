import { createUlid } from "../../../../shared/ddd/ulid";
import { HealthCycleEntity } from "../entities/health-cycle.entity";
import {
  HealthItemEntity,
  type HealthItemProps,
} from "../entities/health-item.entity";
import {
  HealthMixEntity,
  type HealthMixProps,
} from "../entities/health-mix.entity";
import { HealthRuleViolationError } from "../errors/health.error";
import {
  type DomainCyclePattern,
  type DomainCycleSchedule,
  type DomainCycleWindow,
  type DomainDoseUnit,
  type DomainRegimenKind,
  type DomainRegimenUnit,
  describeDomainCycle,
} from "../types/health.types";
import { CalendarDomainService } from "./calendar.service";

export interface HealthPreviewChange {
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

export interface SaveItemInputParams {
  readonly kind?: DomainRegimenKind;
  readonly name: string;
  readonly defaultAmount: number;
  readonly unit: DomainRegimenUnit;
  readonly notes?: string;
}

export interface SaveMixInputParams {
  readonly item: string;
  readonly vialMg: number;
  readonly diluentMl: number;
  readonly beyondUseOn?: string | null;
}

export interface SaveCycleInputParams {
  readonly kind?: DomainRegimenKind;
  readonly name: string;
  readonly times?: readonly string[];
  readonly pattern?: DomainCyclePattern;
  readonly start?: string;
  readonly end?: string | null;
  readonly window?: DomainCycleWindow | null;
  readonly item?: string;
  readonly dose?: number;
  readonly unit?: DomainRegimenUnit;
}

export interface EndCycleInputParams {
  readonly kind?: DomainRegimenKind;
  readonly name: string;
}

export interface HealthMemberPreferences {
  readonly timeZone: string;
  readonly clock: "12h" | "24h";
}

export type StagedHealthPayload =
  | {
      readonly type: "saveItem";
      readonly item: HealthItemProps;
      readonly isNew: boolean;
      readonly historySummary: string;
    }
  | {
      readonly type: "saveMix";
      readonly mix: HealthMixProps;
      readonly historySummary: string;
    }
  | {
      readonly type: "saveCycle";
      readonly id: string;
      readonly itemId: string | null;
      readonly cycle: DomainCycleSchedule;
      readonly isNew: boolean;
      readonly historySummary: string;
    }
  | {
      readonly type: "endCycle";
      readonly cycleId: string;
      readonly kind: DomainRegimenKind;
      readonly cycleName: string;
      readonly itemId: string | null;
      readonly historySummary: string;
    };

export interface StagedHealthChange {
  readonly action: StagedHealthPayload["type"];
  readonly payload: StagedHealthPayload;
  readonly expectedRevision: number;
  readonly title: string;
  readonly changes: [HealthPreviewChange, ...HealthPreviewChange[]];
}

export class HealthConfigurationDomainService {
  private readonly calendar = new CalendarDomainService();

  previewSaveItem(
    seat: number,
    existingItems: readonly HealthItemEntity[],
    input: SaveItemInputParams,
  ): StagedHealthChange {
    const kind: DomainRegimenKind = input.kind ?? "peptide";
    if (kind === "peptide" && input.unit !== "mg" && input.unit !== "mcg") {
      throw new HealthRuleViolationError("Peptide amounts use mg or mcg.");
    }
    const old = existingItems.find(
      (row) =>
        row.kind === kind &&
        row.name.toLowerCase() === input.name.toLowerCase(),
    );
    const nextItem: HealthItemProps =
      kind === "peptide"
        ? {
            id: old?.id ?? createUlid(),
            kind: "peptide",
            name: old?.name ?? input.name,
            defaultAmount: input.defaultAmount,
            unit: input.unit as DomainDoseUnit,
            notes: input.notes ?? old?.notes ?? "",
          }
        : {
            id: old?.id ?? createUlid(),
            kind: "supplement",
            name: old?.name ?? input.name,
            defaultAmount: input.defaultAmount,
            unit: input.unit,
            notes: input.notes ?? old?.notes ?? "",
          };

    const validatedEntity = HealthItemEntity.create({
      seat,
      revision: old?.revision ?? 0,
      item: nextItem,
    });
    const validated: HealthItemProps =
      validatedEntity.kind === "peptide"
        ? {
            id: validatedEntity.id,
            kind: "peptide",
            name: validatedEntity.name,
            defaultAmount: validatedEntity.defaultAmount,
            unit: validatedEntity.unit as DomainDoseUnit,
            notes: validatedEntity.notes,
          }
        : {
            id: validatedEntity.id,
            kind: "supplement",
            name: validatedEntity.name,
            defaultAmount: validatedEntity.defaultAmount,
            unit: validatedEntity.unit,
            notes: validatedEntity.notes,
          };

    const format = (item: {
      defaultAmount: number;
      unit: DomainRegimenUnit;
      notes: string;
    }) =>
      `${item.defaultAmount} ${item.unit}${item.notes ? ` · ${item.notes}` : ""}`;
    const before = old ? format(old) : "Not saved";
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
    input: SaveMixInputParams,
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

    const mixEntity = HealthMixEntity.create({
      seat,
      revision: 0,
      mix: {
        id: createUlid(),
        itemId: item.id,
        vialMg: input.vialMg,
        diluentMl: input.diluentMl,
        mixedAt: this.calendar.localStamp(timeZone, at),
        beyondUseOn: input.beyondUseOn ?? null,
        depletedAt: null,
      },
    });
    const mix: HealthMixProps = {
      id: mixEntity.id,
      itemId: mixEntity.itemId,
      vialMg: mixEntity.vialMg,
      diluentMl: mixEntity.diluentMl,
      mixedAt: mixEntity.mixedAt,
      beyondUseOn: mixEntity.beyondUseOn,
      depletedAt: mixEntity.depletedAt,
    };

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
    input: SaveCycleInputParams,
    preferences: HealthMemberPreferences,
    at = new Date(),
  ): StagedHealthChange {
    const kind: DomainRegimenKind = input.kind ?? "peptide";
    const oldEntity = existingCycles.find(
      (row) =>
        row.kind === kind &&
        row.name.toLowerCase() === input.name.toLowerCase(),
    );
    const old = oldEntity?.schedule;
    if (!old && !input.times) {
      throw new HealthRuleViolationError(
        "I need a time for a new schedule. Try “Schedule Morning daily at 8 am”.",
      );
    }

    const today = this.calendar.localDate(preferences.timeZone, at);
    const candidate: DomainCycleSchedule = {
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
      id: oldEntity?.id ?? createUlid(),
      seat,
      itemId: explicitItem?.id ?? null,
      revision: oldEntity?.revision ?? 0,
      cycle: candidate,
    });
    const validated = validatedEntity.schedule;

    const format = (cycle: DomainCycleSchedule) =>
      describeDomainCycle(cycle, preferences.clock).join(" · ");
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
    input: EndCycleInputParams,
    clock: "12h" | "24h",
  ): StagedHealthChange {
    const kind: DomainRegimenKind = input.kind ?? "peptide";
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
    const old = oldEntity.schedule;
    return {
      action: "endCycle",
      expectedRevision: oldEntity.revision,
      title: "End schedule",
      changes: [
        {
          label: old.name,
          before: describeDomainCycle(old, clock).join(" · "),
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
