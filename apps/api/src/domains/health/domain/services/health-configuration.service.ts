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
  type HealthDoseLogRecord,
} from "../types/health.types";
import { CalendarDomainService } from "./calendar.service";
import {
  DilutionConversionDomainService,
  type InlinePeptideMixParams,
} from "./dilution-conversion.service";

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
  readonly syringeUnits?: number;
  readonly mix?: InlinePeptideMixParams;
}

export interface EndCycleInputParams {
  readonly kind?: DomainRegimenKind;
  readonly name: string;
}

export interface HealthMemberPreferences {
  readonly timeZone: string;
  readonly clock: "12h" | "24h";
}

export interface StagedMixDependency {
  readonly mixId: string;
  readonly revision: number;
  readonly vialMg: number;
  readonly diluentMl: number;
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
      readonly newItem?: {
        readonly item: HealthItemProps;
        readonly historySummary: string;
      };
      readonly newMix?: {
        readonly mix: HealthMixProps;
        readonly historySummary: string;
      };
      readonly mixDependency?: StagedMixDependency;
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

function normalizeNewDisplayName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  if (trimmed === trimmed.toLowerCase() && /^[a-z]/.test(trimmed)) {
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return trimmed;
}

function formatMixLine(mix: {
  readonly vialMg: number;
  readonly diluentMl: number;
  readonly beyondUseOn?: string | null;
}): string {
  const rawConcentration = Number((mix.vialMg / mix.diluentMl).toPrecision(12));
  const concentration = Math.round(rawConcentration * 10_000) / 10_000;
  return `${mix.vialMg} mg in ${mix.diluentMl} ml (${concentration} mg/ml)${
    mix.beyondUseOn ? ` · use by ${mix.beyondUseOn}` : ""
  }`;
}

export class HealthConfigurationDomainService {
  private readonly calendar = new CalendarDomainService();
  private readonly conversion = new DilutionConversionDomainService();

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
    const candidateName = old?.name ?? normalizeNewDisplayName(input.name);
    const nextItem: HealthItemProps =
      kind === "peptide"
        ? {
            id: old?.id ?? createUlid(),
            kind: "peptide",
            name: candidateName,
            defaultAmount: input.defaultAmount,
            unit: input.unit as DomainDoseUnit,
            notes: input.notes ?? old?.notes ?? "",
          }
        : {
            id: old?.id ?? createUlid(),
            kind: "supplement",
            name: candidateName,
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
    const before = old ? format(old) : "";
    const after = format(validated);
    if (old && before === after) {
      throw new HealthRuleViolationError(
        "That matches your current settings. Nothing changed.",
      );
    }

    return {
      action: "saveItem",
      expectedRevision: old?.revision ?? 0,
      title: old ? `Update ${kind}` : `Add ${kind}`,
      changes: [
        {
          label: validated.name,
          before,
          after,
        },
      ],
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
      title: `Save ${item.name} mix`,
      changes: [
        {
          label: "Vial mix",
          before: "",
          after: formatMixLine(mix),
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
    options?: {
      readonly mixes?: readonly HealthMixEntity[];
      readonly logs?: readonly HealthDoseLogRecord[];
      readonly at?: Date;
    },
  ): StagedHealthChange {
    const kind: DomainRegimenKind = input.kind ?? "peptide";
    const mixes = options?.mixes ?? [];
    const logs = options?.logs ?? [];
    const at = options?.at ?? new Date();

    if (
      kind !== "peptide" &&
      (input.syringeUnits !== undefined || input.mix !== undefined)
    ) {
      throw new HealthRuleViolationError(
        "Mixes and syringe units are only supported for peptide items.",
      );
    }
    if (input.syringeUnits !== undefined && input.dose !== undefined) {
      throw new HealthRuleViolationError(
        "Specify either a mg/mcg dose or U-100 syringe units, not both.",
      );
    }

    let oldEntity = existingCycles.find(
      (row) =>
        row.kind === kind &&
        row.name.toLowerCase() === input.name.toLowerCase(),
    );

    const matchedByNameItem = existingItems.find(
      (row) =>
        row.kind === kind &&
        row.name.toLowerCase() === input.name.toLowerCase(),
    );
    const rawTargetItemName =
      input.item ??
      oldEntity?.schedule.item ??
      (matchedByNameItem
        ? matchedByNameItem.name
        : input.syringeUnits !== undefined || input.mix !== undefined
          ? input.name
          : undefined);
    const targetItemName = rawTargetItemName
      ? normalizeNewDisplayName(rawTargetItemName)
      : undefined;

    if (
      !oldEntity &&
      !input.times &&
      targetItemName &&
      input.name.toLowerCase() === targetItemName.toLowerCase()
    ) {
      const itemCycles = existingCycles.filter(
        (row) =>
          row.kind === kind &&
          row.schedule.item?.toLowerCase() === targetItemName.toLowerCase(),
      );
      if (itemCycles.length === 1) {
        oldEntity = itemCycles[0];
      } else if (itemCycles.length > 1) {
        const names = itemCycles.map((row) => row.schedule.name).join(", ");
        throw new HealthRuleViolationError(
          `You have multiple ${targetItemName} schedules (${names}). Tell me which schedule to update or specify a clock time.`,
        );
      }
    }

    const existingItem = targetItemName
      ? existingItems.find(
          (row) =>
            row.kind === kind &&
            row.name.toLowerCase() === targetItemName.toLowerCase(),
        )
      : undefined;

    if (!existingItem && targetItemName && kind === "peptide") {
      const supplementConflict = existingItems.find(
        (row) =>
          row.kind === "supplement" &&
          row.name.toLowerCase() === targetItemName.toLowerCase(),
      );
      if (
        supplementConflict &&
        (input.syringeUnits !== undefined || input.mix !== undefined)
      ) {
        throw new HealthRuleViolationError(
          "Mixes and syringe units are only supported for peptide items.",
        );
      }
    }

    const old = oldEntity?.schedule;
    const today = this.calendar.localDate(preferences.timeZone, at);
    const stamp = this.calendar.localStamp(preferences.timeZone, at);
    const needsTime = !old && (!input.times || input.times.length === 0);
    const needsPeriodicity =
      kind === "peptide" &&
      !old &&
      input.pattern === undefined &&
      input.window === undefined;
    const displayLabel =
      existingItem?.name ??
      targetItemName ??
      old?.name ??
      normalizeNewDisplayName(input.name);
    const scheduleSummary = this.describePendingSchedule(input, old);

    const resolvedMix =
      kind === "peptide"
        ? this.conversion.resolveMixForPeptideCycle({
            itemLabel: displayLabel,
            existingItem,
            mixes,
            logs,
            inlineMix: input.mix,
            syringeUnits: input.syringeUnits,
            today,
            needsTime,
            scheduleSummary: input.window
              ? `${input.window.on} days on, ${input.window.off} days off`
              : undefined,
          })
        : undefined;

    const conversion =
      input.syringeUnits !== undefined && resolvedMix
        ? this.conversion.convertSyringeUnitsToMass({
            syringeUnits: input.syringeUnits,
            vialMg: resolvedMix.vialMg,
            diluentMl: resolvedMix.diluentMl,
          })
        : undefined;

    let stagedNewItem:
      | {
          readonly item: HealthItemProps;
          readonly historySummary: string;
        }
      | undefined;

    if (targetItemName && !existingItem) {
      const derivedDose = conversion?.dose ?? input.dose;
      // A mass or supplement amount is enough to create its item. A vial is
      // needed only when the member supplied syringe units instead of mass.
      const derivedUnit = conversion?.unit ?? input.unit;
      if (derivedDose === undefined || derivedUnit === undefined) {
        throw new HealthRuleViolationError(
          `Tell me the ${displayLabel} amount and unit${
            kind === "peptide"
              ? " (mg, mcg, or U-100 units with a vial mix)"
              : ""
          }${needsTime ? ", plus what time to put it on Today" : ""}.`,
        );
      }
      const createdItemEntity = HealthItemEntity.create({
        seat,
        revision: 0,
        item:
          kind === "peptide"
            ? {
                id: createUlid(),
                kind: "peptide",
                name: targetItemName,
                defaultAmount: derivedDose,
                unit: derivedUnit as DomainDoseUnit,
                notes: "",
              }
            : {
                id: createUlid(),
                kind: "supplement",
                name: targetItemName,
                defaultAmount: derivedDose,
                unit: derivedUnit,
                notes: "",
              },
      });
      stagedNewItem = {
        item:
          createdItemEntity.kind === "peptide"
            ? {
                id: createdItemEntity.id,
                kind: "peptide",
                name: createdItemEntity.name,
                defaultAmount: createdItemEntity.defaultAmount,
                unit: createdItemEntity.unit as DomainDoseUnit,
                notes: createdItemEntity.notes,
              }
            : {
                id: createdItemEntity.id,
                kind: "supplement",
                name: createdItemEntity.name,
                defaultAmount: createdItemEntity.defaultAmount,
                unit: createdItemEntity.unit,
                notes: createdItemEntity.notes,
              },
        historySummary: `Saved ${kind} ${createdItemEntity.name}`,
      };
    }

    if (needsTime) {
      if (
        targetItemName ||
        input.window ||
        input.pattern ||
        input.syringeUnits !== undefined ||
        input.dose !== undefined
      ) {
        throw new HealthRuleViolationError(
          needsPeriodicity
            ? `${displayLabel}: ${scheduleSummary}. What time should I put it on Today, and how often should it repeat? You can say ‘morning daily’ or ‘8 am daily’.`
            : `${displayLabel}: ${scheduleSummary}. What time should I put it on Today? You can say ‘morning’ or ‘8 am’.`,
        );
      }
      throw new HealthRuleViolationError(
        "I need a time for a new schedule. Try “Schedule Morning daily in the morning”.",
      );
    }

    if (needsPeriodicity) {
      throw new HealthRuleViolationError(
        `${displayLabel}: tell me how often this should repeat. You can say daily, every few days, certain weekdays, or an on/off cycle.`,
      );
    }

    const resolvedItemId = stagedNewItem?.item.id ?? existingItem?.id ?? null;
    const resolvedItemName = stagedNewItem?.item.name ?? existingItem?.name;

    let stagedNewMix:
      | {
          readonly mix: HealthMixProps;
          readonly historySummary: string;
        }
      | undefined;
    if (resolvedMix?.mode === "create") {
      if (!resolvedItemId || !resolvedItemName) {
        throw new HealthRuleViolationError(
          "Save that peptide item first, then save a mix.",
        );
      }
      const mixEntity = HealthMixEntity.create({
        seat,
        revision: 0,
        mix: {
          id: createUlid(),
          itemId: resolvedItemId,
          vialMg: resolvedMix.vialMg,
          diluentMl: resolvedMix.diluentMl,
          mixedAt: stamp,
          beyondUseOn: resolvedMix.beyondUseOn,
          depletedAt: null,
        },
      });
      stagedNewMix = {
        mix: {
          id: mixEntity.id,
          itemId: mixEntity.itemId,
          vialMg: mixEntity.vialMg,
          diluentMl: mixEntity.diluentMl,
          mixedAt: mixEntity.mixedAt,
          beyondUseOn: mixEntity.beyondUseOn,
          depletedAt: mixEntity.depletedAt,
        },
        historySummary: `Saved mix for ${resolvedItemName}: ${mixEntity.vialMg} mg in ${mixEntity.diluentMl} ml`,
      };
    }

    const { syringeUnits: _syringeUnits, mix: _mix, ...scheduleFields } = input;
    const resolvedDose = conversion?.dose ?? scheduleFields.dose;
    const resolvedUnit: DomainRegimenUnit | undefined =
      conversion?.unit ??
      scheduleFields.unit ??
      (resolvedDose !== undefined
        ? (old?.unit ?? existingItem?.unit ?? stagedNewItem?.item.unit)
        : undefined);

    const candidate: DomainCycleSchedule = {
      start: today,
      end: null,
      window: null,
      pattern: "daily",
      times: [],
      ...old,
      ...this.definedProperties(scheduleFields),
      ...(resolvedItemName ? { item: resolvedItemName } : {}),
      ...(resolvedDose !== undefined ? { dose: resolvedDose } : {}),
      ...(resolvedUnit !== undefined ? { unit: resolvedUnit } : {}),
      kind,
      name: old?.name ?? normalizeNewDisplayName(input.name),
    };

    if (
      kind === "peptide" &&
      candidate.unit &&
      candidate.unit !== "mg" &&
      candidate.unit !== "mcg"
    ) {
      throw new HealthRuleViolationError("Peptide amounts use mg or mcg.");
    }

    const validatedEntity = HealthCycleEntity.create({
      id: oldEntity?.id ?? createUlid(),
      seat,
      itemId: resolvedItemId,
      revision: oldEntity?.revision ?? 0,
      cycle: candidate,
    });
    const validated = validatedEntity.schedule;

    const canonical = (cycle: DomainCycleSchedule) =>
      describeDomainCycle(cycle, preferences.clock).join(" · ");
    if (old && canonical(old) === canonical(validated) && !stagedNewMix) {
      throw new HealthRuleViolationError(
        "That matches your current settings. Nothing changed.",
      );
    }

    const changes: HealthPreviewChange[] = [];
    const hasDedicatedDoseRow = Boolean(conversion || stagedNewItem);

    if (stagedNewMix && resolvedItemName) {
      changes.push({
        label: stagedNewItem ? "Vial mix" : "New vial mix",
        before: "",
        after: formatMixLine(stagedNewMix.mix),
      });
    } else if (resolvedMix?.mode === "existing" && resolvedItemName) {
      changes.push({
        label: "Saved vial mix",
        before: "",
        after: formatMixLine(resolvedMix),
      });
    }

    if (conversion) {
      const unitsWord = conversion.syringeUnits === 1 ? "unit" : "units";
      changes.push({
        label: "Dose",
        before: "",
        after: `${conversion.syringeUnits} ${unitsWord} on a U-100 syringe (${conversion.drawMl} ml) = ${conversion.dose} ${conversion.unit}`,
      });
    } else if (stagedNewItem) {
      changes.push({
        label: "Dose",
        before: "",
        after: `${stagedNewItem.item.defaultAmount} ${stagedNewItem.item.unit}`,
      });
    }

    const scheduleLabel =
      resolvedItemName &&
      validated.name.toLowerCase() !== resolvedItemName.toLowerCase()
        ? `Schedule · ${validated.name}`
        : "Schedule";
    const beforeSchedule = old
      ? this.formatReadableSchedule(old, preferences.clock, today, {
          includeItem: !resolvedItemName,
          includeDose: true,
          compareWith: validated,
        })
      : "";
    const afterSchedule = this.formatReadableSchedule(
      validated,
      preferences.clock,
      today,
      {
        includeItem: Boolean(
          validated.item &&
          validated.item.toLowerCase() !== validated.name.toLowerCase(),
        ),
        includeDose: Boolean(old) || !hasDedicatedDoseRow,
        compareWith: old,
      },
    );
    changes.push({
      label: scheduleLabel,
      before: beforeSchedule,
      after: afterSchedule,
    });

    const mixDependency: StagedMixDependency | undefined =
      resolvedMix?.mode === "existing"
        ? {
            mixId: resolvedMix.mixId,
            revision: resolvedMix.revision,
            vialMg: resolvedMix.vialMg,
            diluentMl: resolvedMix.diluentMl,
          }
        : undefined;

    const title = stagedNewItem
      ? `Add ${stagedNewItem.item.name}`
      : old
        ? `Update ${validated.name}`
        : `Schedule ${resolvedItemName ?? validated.name}`;

    return {
      action: "saveCycle",
      expectedRevision: oldEntity?.revision ?? 0,
      title,
      changes: changes as [HealthPreviewChange, ...HealthPreviewChange[]],
      payload: {
        type: "saveCycle",
        id: validatedEntity.id,
        itemId: validatedEntity.itemId,
        cycle: validated,
        isNew: !oldEntity,
        historySummary: old
          ? `Updated cycle ${validated.name}`
          : `Started cycle ${validated.name}`,
        ...(stagedNewItem ? { newItem: stagedNewItem } : {}),
        ...(stagedNewMix ? { newMix: stagedNewMix } : {}),
        ...(mixDependency ? { mixDependency } : {}),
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
      title: `End ${old.name}`,
      changes: [
        {
          label: "Schedule",
          before: this.formatReadableSchedule(old, clock, "", {
            includeItem: true,
            includeDose: true,
          }),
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

  private formatReadableSchedule(
    cycle: DomainCycleSchedule,
    clock: "12h" | "24h",
    today: string,
    options: {
      readonly includeItem: boolean;
      readonly includeDose: boolean;
      readonly compareWith?: DomainCycleSchedule;
    },
  ): string {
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

    const parts = [`${when} at ${times.join(", ")}`, window];

    const showStart =
      Boolean(today && cycle.start !== today) ||
      Boolean(options.compareWith && options.compareWith.start !== cycle.start);
    if (showStart) {
      parts.push(`starts ${cycle.start}`);
    }

    if (cycle.end) {
      parts.push(`until ${cycle.end}`);
    } else if (options.compareWith?.end) {
      parts.push("no end date");
    }

    if (options.includeItem && cycle.item) {
      parts.push(cycle.item);
    }

    if (options.includeDose) {
      if (cycle.dose && cycle.unit) {
        parts.push(`${cycle.dose} ${cycle.unit}`);
      } else if (options.compareWith?.dose) {
        parts.push("no planned dose");
      }
    }

    return parts.join(" · ");
  }

  private describePendingSchedule(
    input: SaveCycleInputParams,
    old?: DomainCycleSchedule,
  ): string {
    const window = input.window !== undefined ? input.window : old?.window;
    if (window) {
      return `${window.on} days on, ${window.off} days off`;
    }
    const pattern = input.pattern ?? old?.pattern;
    if (!pattern) {
      return "repeat schedule not set";
    }
    if (pattern === "daily") {
      return "daily";
    }
    if ("every" in pattern) {
      return `every ${pattern.every} days`;
    }
    return pattern.days.join(", ");
  }

  private definedProperties<T extends object>(input: T): Partial<T> {
    return Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as Partial<T>;
  }
}
