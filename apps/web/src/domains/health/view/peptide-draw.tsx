import { Link } from "@tanstack/react-router";
import type { Today } from "@house/contract";
import { ItemDescription, ItemTitle } from "@house/ui/components/item";
import { formatPullInstruction } from "../syringe-units";

export function PeptideDoseCopy({
  dose,
  manageTo = "/peptides/cycles",
}: {
  dose: Today["doses"][number];
  manageTo?: "/peptides/cycles" | "/peptides/calculator";
}) {
  const amount =
    dose.occurrence.amount && dose.occurrence.unit
      ? `${dose.occurrence.amount} ${dose.occurrence.unit}`
      : "No planned amount";
  const mix = dose.mixLabel ?? "No active mix";

  return (
    <>
      <ItemTitle>{dose.itemName}</ItemTitle>
      {dose.drawUnits != null ? (
        <p className="today-pull">{formatPullInstruction(dose.drawUnits)}</p>
      ) : dose.mixLabel ? null : (
        <p className="today-pull today-pull-missing">
          Units need a saved mix. <Link to={manageTo}>Save mix</Link>
        </p>
      )}
      <ItemDescription>
        {amount} · {mix}
      </ItemDescription>
    </>
  );
}
