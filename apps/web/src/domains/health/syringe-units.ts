import { calculateDilution, type DoseUnit, type Mix } from "@house/contract";

export function pickActiveMix(
  mixes: readonly Mix[],
  itemId: string,
  today: string,
): Mix | undefined {
  return mixes
    .filter(
      (mix) =>
        mix.itemId === itemId &&
        !mix.depletedAt &&
        (!mix.beyondUseOn || mix.beyondUseOn >= today),
    )
    .sort((left, right) => right.mixedAt.localeCompare(left.mixedAt))[0];
}

export function mixLabel(mix: Pick<Mix, "vialMg" | "diluentMl">): string {
  return `${mix.vialMg} mg in ${mix.diluentMl} ml`;
}

export function syringeUnitsForDose(input: {
  mix: Pick<Mix, "vialMg" | "diluentMl">;
  dose: number;
  doseUnit: DoseUnit;
}): number | null {
  try {
    return calculateDilution({
      vialMg: input.mix.vialMg,
      diluentMl: input.mix.diluentMl,
      dose: input.dose,
      doseUnit: input.doseUnit,
    }).syringeUnits;
  } catch {
    return null;
  }
}

export function formatSyringeUnits(units: number): string {
  return `${units.toFixed(1)} units`;
}

export function formatPullInstruction(units: number): string {
  return `Pull ${formatSyringeUnits(units)}`;
}

export function isPeptideDoseUnit(unit: string | undefined): unit is DoseUnit {
  return unit === "mg" || unit === "mcg";
}
