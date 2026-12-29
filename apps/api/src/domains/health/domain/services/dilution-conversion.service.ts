import type { HealthItemEntity } from "../entities/health-item.entity";
import type { HealthMixEntity } from "../entities/health-mix.entity";
import { HealthRuleViolationError } from "../errors/health.error";
import {
  DOMAIN_U100_UNITS_PER_ML,
  domainAmountSchema,
  domainAmountToMg,
  type DomainDoseUnit,
  type DomainRegimenUnit,
  type HealthDoseLogRecord,
} from "../types/health.types";

export interface InlinePeptideMixParams {
  readonly vialMg: number;
  readonly diluentMl: number;
  readonly beyondUseOn?: string | null;
}

export interface InverseDilutionResult {
  readonly syringe: "U-100";
  readonly unitsPerMl: typeof DOMAIN_U100_UNITS_PER_ML;
  readonly syringeUnits: number;
  readonly drawMl: number;
  readonly vialMg: number;
  readonly diluentMl: number;
  readonly concentrationMgPerMl: number;
  readonly dose: number;
  readonly unit: DomainDoseUnit;
}

export type ResolvedPeptideMix =
  | {
      readonly mode: "existing";
      readonly mixId: string;
      readonly revision: number;
      readonly vialMg: number;
      readonly diluentMl: number;
      readonly beyondUseOn: string | null;
    }
  | {
      readonly mode: "create";
      readonly vialMg: number;
      readonly diluentMl: number;
      readonly beyondUseOn: string | null;
    };

function isPeptideUnit(
  unit: DomainRegimenUnit | null | undefined,
): unit is DomainDoseUnit {
  return unit === "mg" || unit === "mcg";
}

function cleanFloat(value: number): number {
  return Number(value.toPrecision(12));
}

function roundTo4Decimals(value: number): number {
  return Math.round(cleanFloat(value) * 10_000) / 10_000;
}

export class DilutionConversionDomainService {
  remainingMg(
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
    return Math.max(0, cleanFloat(mix.vialMg - used));
  }

  usableMixesForItem(params: {
    readonly itemId: string;
    readonly mixes: readonly HealthMixEntity[];
    readonly logs: readonly HealthDoseLogRecord[];
    readonly today: string;
  }): {
    readonly usable: HealthMixEntity[];
    readonly hadDepleted: boolean;
    readonly hadExpired: boolean;
  } {
    const { itemId, mixes, logs, today } = params;
    const itemMixes = mixes.filter((mix) => mix.itemId === itemId);
    let hadDepleted = false;
    let hadExpired = false;
    const usable: HealthMixEntity[] = [];

    for (const mix of itemMixes) {
      if (mix.depletedAt || this.remainingMg(mix, logs) <= 0) {
        hadDepleted = true;
        continue;
      }
      if (mix.beyondUseOn && mix.beyondUseOn < today) {
        hadExpired = true;
        continue;
      }
      usable.push(mix);
    }

    return { usable, hadDepleted, hadExpired };
  }

  isMixStillUsableForCycle(params: {
    readonly mix: HealthMixEntity | null;
    readonly logs: readonly HealthDoseLogRecord[];
    readonly vialMg: number;
    readonly diluentMl: number;
    readonly today: string;
  }): boolean {
    const { mix, logs, vialMg, diluentMl, today } = params;
    if (!mix) return false;
    if (mix.depletedAt !== null) return false;
    if (mix.vialMg !== vialMg || mix.diluentMl !== diluentMl) return false;
    if (mix.beyondUseOn !== null && mix.beyondUseOn < today) return false;
    return this.remainingMg(mix, logs) > 0;
  }

  convertSyringeUnitsToMass(params: {
    readonly syringeUnits: number;
    readonly vialMg: number;
    readonly diluentMl: number;
  }): InverseDilutionResult {
    const { syringeUnits, vialMg, diluentMl } = params;
    if (
      !Number.isFinite(syringeUnits) ||
      syringeUnits <= 0 ||
      !Number.isFinite(vialMg) ||
      vialMg <= 0 ||
      !Number.isFinite(diluentMl) ||
      diluentMl <= 0
    ) {
      throw new HealthRuleViolationError(
        "Syringe units, vial mg, and diluent ml must all be positive numbers.",
      );
    }

    const drawMl = cleanFloat(syringeUnits / DOMAIN_U100_UNITS_PER_ML);
    if (drawMl > diluentMl) {
      throw new HealthRuleViolationError(
        `${syringeUnits} U-100 units (${drawMl} ml) exceeds the ${diluentMl} ml vial volume. Check the syringe markings or mix.`,
      );
    }

    const concentrationMgPerMl = cleanFloat(vialMg / diluentMl);
    const massMg = cleanFloat(
      (syringeUnits * vialMg) / (DOMAIN_U100_UNITS_PER_ML * diluentMl),
    );
    const massMcg = cleanFloat((syringeUnits * vialMg * 10) / diluentMl);

    const useMg =
      massMcg > 1_000_000 ||
      (massMg >= 1 && roundTo4Decimals(massMg) === massMg);
    const dose = useMg ? roundTo4Decimals(massMg) : roundTo4Decimals(massMcg);
    const unit: DomainDoseUnit = useMg ? "mg" : "mcg";

    const parsedDose = domainAmountSchema.safeParse(dose);
    if (!parsedDose.success) {
      throw new HealthRuleViolationError(
        "Converted dose is outside the supported range. Check your syringe markings and mix.",
      );
    }

    return {
      syringe: "U-100",
      unitsPerMl: DOMAIN_U100_UNITS_PER_ML,
      syringeUnits,
      drawMl,
      vialMg,
      diluentMl,
      concentrationMgPerMl,
      dose: parsedDose.data,
      unit,
    };
  }

  resolveMixForPeptideCycle(params: {
    readonly itemLabel: string;
    readonly existingItem?: HealthItemEntity;
    readonly mixes: readonly HealthMixEntity[];
    readonly logs: readonly HealthDoseLogRecord[];
    readonly inlineMix?: InlinePeptideMixParams;
    readonly syringeUnits?: number;
    readonly today: string;
    readonly needsTime: boolean;
    readonly scheduleSummary?: string;
  }): ResolvedPeptideMix | undefined {
    const {
      itemLabel,
      existingItem,
      mixes,
      logs,
      inlineMix,
      syringeUnits,
      today,
      needsTime,
      scheduleSummary,
    } = params;

    const mixStats = existingItem
      ? this.usableMixesForItem({
          itemId: existingItem.id,
          mixes,
          logs,
          today,
        })
      : { usable: [], hadDepleted: false, hadExpired: false };

    if (inlineMix) {
      if (inlineMix.beyondUseOn && inlineMix.beyondUseOn < today) {
        throw new HealthRuleViolationError(
          "That mix beyond-use date has already passed. Enter a current mix.",
        );
      }
      // If multiple usable mixes existed and the member specified one matching
      // an already-saved usable mix, select it instead of duplicating it.
      if (mixStats.usable.length > 1) {
        const matchingExisting = [...mixStats.usable]
          .reverse()
          .find(
            (mix) =>
              mix.vialMg === inlineMix.vialMg &&
              mix.diluentMl === inlineMix.diluentMl &&
              (inlineMix.beyondUseOn === undefined ||
                mix.beyondUseOn === inlineMix.beyondUseOn),
          );
        if (matchingExisting) {
          return {
            mode: "existing",
            mixId: matchingExisting.id,
            revision: matchingExisting.revision,
            vialMg: matchingExisting.vialMg,
            diluentMl: matchingExisting.diluentMl,
            beyondUseOn: matchingExisting.beyondUseOn,
          };
        }
      }
      return {
        mode: "create",
        vialMg: inlineMix.vialMg,
        diluentMl: inlineMix.diluentMl,
        beyondUseOn: inlineMix.beyondUseOn ?? null,
      };
    }

    if (syringeUnits === undefined) {
      return undefined;
    }

    if (mixStats.usable.length === 1) {
      const selected = mixStats.usable[0];
      return {
        mode: "existing",
        mixId: selected.id,
        revision: selected.revision,
        vialMg: selected.vialMg,
        diluentMl: selected.diluentMl,
        beyondUseOn: selected.beyondUseOn,
      };
    }

    if (mixStats.usable.length > 1) {
      const options = mixStats.usable
        .map((mix) => `${mix.vialMg} mg in ${mix.diluentMl} ml`)
        .join(" or ");
      const timePrompt = needsTime
        ? " and what time to put it on Today (like ‘8 am’)"
        : "";
      throw new HealthRuleViolationError(
        `You have multiple active ${itemLabel} mixes (${options}). Which vial mix should I use to convert ${syringeUnits} U-100 units${timePrompt}?`,
      );
    }

    const scheduleNote = scheduleSummary ? ` (${scheduleSummary})` : "";
    const timeSuffix = needsTime
      ? ", plus what time to put it on Today (for example, ‘10 mg in 2 ml at 8 am’)"
      : " (for example, ‘10 mg in 2 ml’)";

    if (mixStats.hadExpired) {
      throw new HealthRuleViolationError(
        `Your saved ${itemLabel} mix is past its beyond-use date. To convert ${syringeUnits} U-100 units${scheduleNote}, tell me the current vial strength in mg and diluent volume in ml${timeSuffix}.`,
      );
    }

    if (mixStats.hadDepleted) {
      throw new HealthRuleViolationError(
        `Your saved ${itemLabel} mix is depleted. To convert ${syringeUnits} U-100 units${scheduleNote}, tell me the new vial strength in mg and diluent volume in ml${timeSuffix}.`,
      );
    }

    throw new HealthRuleViolationError(
      `To convert ${syringeUnits} U-100 units for ${itemLabel}${scheduleNote}, tell me the vial strength in mg and diluent volume in ml${timeSuffix}.`,
    );
  }
}
