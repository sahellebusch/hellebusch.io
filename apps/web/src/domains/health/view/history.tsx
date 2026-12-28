import type { RegimenKind } from "@house/contract";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { Field, FieldLabel } from "@house/ui/components/field";
import { useHistoryVm } from "../vm/use-history-vm";

export function HistoryView({
  sessionKey,
  kind = "peptide",
}: {
  sessionKey: string;
  kind?: RegimenKind;
}) {
  const vm = useHistoryVm(sessionKey, kind);
  const rows = vm.history.data?.items ?? [];
  const isPeptide = kind === "peptide";
  const noun = isPeptide ? "peptide" : "supplement";
  return (
    <div className="health-panel">
      <p className="lede">
        {isPeptide
          ? "Mixes, doses, skips, corrections, and cycle changes."
          : "Doses, skips, corrections, and cycle changes."}
      </p>
      <Field>
        <FieldLabel htmlFor="historyItem">Filter by {noun}</FieldLabel>
        <select
          id="historyItem"
          value={vm.itemId}
          onChange={(event) => vm.setItemId(event.target.value)}
        >
          <option value="">All {noun}s</option>
          {vm.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      {vm.latestLogId && (
        <Button
          variant="outline"
          disabled={vm.busy}
          onClick={() => vm.onVoid(vm.latestLogId!)}
        >
          Void latest log
        </Button>
      )}
      {rows.length ? (
        rows.map((event) => (
          <Card key={event.id}>
            <CardHeader>
              <CardTitle>{event.summary}</CardTitle>
              <CardDescription>
                {event.kind} · {event.at}
              </CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))
      ) : (
        <p>No history yet.</p>
      )}
    </div>
  );
}
