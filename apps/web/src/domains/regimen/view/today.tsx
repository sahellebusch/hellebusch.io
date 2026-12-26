import { Link } from "@tanstack/react-router";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { PreviewCard } from "./preview";
import { useTodayVm } from "../vm/use-today-vm";

export function TodayView({ sessionKey }: { sessionKey: string }) {
  const vm = useTodayVm(sessionKey);
  const data = vm.today.data;
  if (!data)
    return (
      <p>{vm.today.isError ? "Couldn’t load today." : "Loading today…"}</p>
    );
  return (
    <section className="peptide">
      <h1>Today</h1>
      <p className="lede">
        Peptide doses for {data.date}. Streak {data.streak.current} · longest{" "}
        {data.streak.longest}.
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
            <CardTitle>No peptides yet</CardTitle>
            <CardDescription>
              Add a peptide and cycle before doses can appear here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/peptides/cycles">Open cycles</Link>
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
                {dose.mixLabel ? ` · ${dose.mixLabel}` : " · No active mix"}
                {dose.drawUnits != null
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
              <Link to="/peptides/calculator">Calculator</Link>
            </CardContent>
          </Card>
        ))
      ) : (
        <p>No peptide doses are due today.</p>
      )}
      {data.mixes.map((mix) => (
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
    </section>
  );
}
