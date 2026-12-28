import { Link } from "@tanstack/react-router";
import type { RegimenKind } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { useTodayVm } from "../vm/use-today-vm";
import { PreviewCard } from "./preview";

export function TodayView({
  sessionKey,
  kind = "peptide",
}: {
  sessionKey: string;
  kind?: RegimenKind;
}) {
  const vm = useTodayVm(sessionKey, kind);
  const data = vm.today.data;
  const isPeptide = kind === "peptide";
  const noun = isPeptide ? "peptide" : "supplement";
  const titleNoun = isPeptide ? "Peptide" : "Supplement";
  const cyclesPath = isPeptide ? "/peptides/cycles" : "/supplements/cycles";

  if (!data)
    return (
      <p>{vm.today.isError ? "Couldn’t load today." : "Loading today…"}</p>
    );
  return (
    <div className="health-panel">
      <p className="lede">
        {titleNoun} doses for {data.date}. Streak {data.streak.current} ·
        longest {data.streak.longest}.
      </p>
      {vm.error && <p role="alert">{vm.error}</p>}
      {data.banners.map((banner) => (
        <Card key={banner.cycleName} className="banner">
          <CardHeader>
            <CardTitle>Turn cycle off</CardTitle>
            <CardDescription>{banner.message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              disabled={vm.busy}
              onClick={() => vm.onTurnOff(banner.cycleName)}
            >
              Turn off {banner.cycleName}
            </Button>
          </CardContent>
        </Card>
      ))}
      {vm.preview && (
        <PreviewCard
          preview={vm.preview}
          busy={vm.busy}
          onConfirm={vm.onConfirm}
          onCancel={vm.onCancel}
        />
      )}
      {!vm.items.length && (
        <Card>
          <CardHeader>
            <CardTitle>No {noun}s yet</CardTitle>
            <CardDescription>
              Add a {noun} and cycle before doses can appear here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to={cyclesPath}>Open cycles</Link>
          </CardContent>
        </Card>
      )}
      {data.doses.length ? (
        data.doses.map((dose) => (
          <Card key={dose.occurrence.id}>
            <CardHeader>
              <CardTitle>
                {dose.itemName} · {dose.occurrence.time}
              </CardTitle>
              <CardDescription>
                {dose.occurrence.amount && dose.occurrence.unit
                  ? `${dose.occurrence.amount} ${dose.occurrence.unit}`
                  : "No planned amount"}
                {isPeptide
                  ? dose.mixLabel
                    ? ` · ${dose.mixLabel}`
                    : " · No active mix"
                  : ""}
                {isPeptide && dose.drawUnits != null
                  ? ` · ${dose.drawUnits.toFixed(1)} U-100 units`
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="row">
              <Badge variant="secondary">{dose.occurrence.status}</Badge>
              {dose.occurrence.status === "due" && dose.occurrence.itemId && (
                <>
                  <Button
                    disabled={vm.busy}
                    onClick={() =>
                      vm.onLog(
                        dose.occurrence.itemId!,
                        dose.occurrence.id,
                        dose.mixId,
                      )
                    }
                  >
                    Log taken
                  </Button>
                  <Button
                    variant="outline"
                    disabled={vm.busy}
                    onClick={() => vm.onSkip(dose.occurrence.id)}
                  >
                    Skip
                  </Button>
                </>
              )}
              {isPeptide && <Link to="/peptides/calculator">Calculator</Link>}
            </CardContent>
          </Card>
        ))
      ) : (
        <p>No {noun} doses are due today.</p>
      )}
      {isPeptide &&
        data.mixes.map((mix) => (
          <Card key={mix.id}>
            <CardHeader>
              <CardTitle>{mix.itemName} mix</CardTitle>
              <CardDescription>
                {mix.remainingMg.toFixed(2)} mg left · {mix.daysSinceMixed} days
                since mixed
                {mix.beyondUseOn ? ` · beyond-use ${mix.beyondUseOn}` : ""}
                {mix.low ? " · few doses left" : ""}
              </CardDescription>
            </CardHeader>
          </Card>
        ))}
    </div>
  );
}
