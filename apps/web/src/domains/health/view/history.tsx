import type { HistoryEvent, RegimenKind } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import { Field, FieldLabel } from "@house/ui/components/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@house/ui/components/table";
import { useHistoryVm } from "../vm/use-history-vm";

const kindLabels: Record<HistoryEvent["kind"], string> = {
  item: "Item",
  mix: "Mix",
  taken: "Taken",
  skipped: "Skipped",
  corrected: "Corrected",
  voided: "Voided",
  cycle: "Cycle",
  cycleOff: "Cycle off",
  missed: "Missed",
};

const kindTones: Record<
  HistoryEvent["kind"],
  "default" | "secondary" | "outline" | "destructive"
> = {
  item: "secondary",
  mix: "secondary",
  taken: "default",
  skipped: "outline",
  corrected: "secondary",
  voided: "outline",
  cycle: "secondary",
  cycleOff: "outline",
  missed: "destructive",
};

function formatHistoryAt(at: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(at));
}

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
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-3">Event</TableHead>
                <TableHead className="w-28 px-3">Type</TableHead>
                <TableHead className="w-44 px-3">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((event) => (
                <TableRow key={event.id}>
                  <TableCell className="px-3 py-1.5 font-medium whitespace-normal">
                    {event.summary}
                  </TableCell>
                  <TableCell className="px-3 py-1.5">
                    <Badge variant={kindTones[event.kind]}>
                      {kindLabels[event.kind]}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-muted-foreground">
                    <time dateTime={event.at}>{formatHistoryAt(event.at)}</time>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p>No history yet.</p>
      )}
    </div>
  );
}
