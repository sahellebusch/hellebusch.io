import { Link } from "@tanstack/react-router";
import { FlaskConical, Pill } from "lucide-react";
import type { RegimenKind, Today } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@house/ui/components/empty";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@house/ui/components/item";
import { formatDisplayDate } from "../../workout/view/format";
import { mixLabel } from "../syringe-units";
import { useTodayVm } from "../vm/use-today-vm";
import { PeptideDoseCopy } from "./peptide-draw";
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
  const Icon = isPeptide ? FlaskConical : Pill;

  if (!data)
    return (
      <p>{vm.today.isError ? "Couldn’t load today." : "Loading today…"}</p>
    );

  const dueCount = data.doses.filter(
    (dose) => dose.occurrence.status === "due",
  ).length;

  return (
    <div className="health-panel">
      <p className="lede">
        {titleNoun} doses for {formatDisplayDate(data.date)}.
      </p>
      <div className="health-streaks">
        <Badge variant="secondary">Streak {data.streak.current}</Badge>
        <Badge variant="outline">Longest {data.streak.longest}</Badge>
      </div>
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
      {!vm.items.length ? (
        <Empty className="border border-dashed bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon />
            </EmptyMedia>
            <EmptyTitle>No {noun}s yet</EmptyTitle>
            <EmptyDescription>
              Add a {noun} and cycle before doses can appear here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to={cyclesPath} />}>Open Manage</Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Card className="today-widget" data-domain={kind}>
          <CardHeader className="today-widget-head">
            <CardTitle className="today-widget-title">
              <span className="today-widget-icon">
                <Icon />
              </span>
              Today
            </CardTitle>
            <CardDescription>
              {dueCount === 0
                ? "Nothing left to log"
                : `${dueCount} ${dueCount === 1 ? "dose" : "doses"} left`}
            </CardDescription>
            {dueCount > 0 && (
              <CardAction>
                <Badge>{dueCount} due</Badge>
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            {data.doses.length ? (
              <ItemGroup>
                {data.doses.map((dose) => {
                  const due = dose.occurrence.status === "due";
                  return (
                    <Item
                      key={dose.occurrence.id}
                      variant={due ? "outline" : "muted"}
                      size="sm"
                    >
                      <ItemMedia className="w-12 text-sm text-muted-foreground">
                        {dose.occurrence.time}
                      </ItemMedia>
                      <ItemContent>
                        {isPeptide ? (
                          <PeptideDoseCopy dose={dose} />
                        ) : (
                          <>
                            <ItemTitle>{dose.itemName}</ItemTitle>
                            <ItemDescription>
                              {doseDetail(dose)}
                            </ItemDescription>
                          </>
                        )}
                      </ItemContent>
                      <ItemActions
                        className={
                          due
                            ? "max-sm:basis-full max-sm:justify-end"
                            : undefined
                        }
                      >
                        {due && dose.occurrence.itemId ? (
                          <>
                            <Button
                              size="sm"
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
                              size="sm"
                              variant="outline"
                              disabled={vm.busy}
                              onClick={() => vm.onSkip(dose.occurrence.id)}
                            >
                              Skip
                            </Button>
                          </>
                        ) : (
                          <Badge
                            variant={
                              dose.occurrence.status === "done"
                                ? "default"
                                : dose.occurrence.status === "missed"
                                  ? "destructive"
                                  : "outline"
                            }
                          >
                            {doseStatusLabel(dose.occurrence.status)}
                          </Badge>
                        )}
                      </ItemActions>
                    </Item>
                  );
                })}
              </ItemGroup>
            ) : (
              <Empty className="p-4">
                <EmptyHeader>
                  <EmptyTitle>None due today</EmptyTitle>
                  <EmptyDescription>
                    No {noun} doses are scheduled for today.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </CardContent>
          {isPeptide && (
            <footer className="today-widget-footer">
              <Button
                variant="outline"
                render={<Link to="/peptides/calculator" />}
              >
                Calculator
              </Button>
            </footer>
          )}
        </Card>
      )}
      {isPeptide &&
        data.mixes.map((mix) => {
          const saved = vm.mixes.find((entry) => entry.id === mix.id);
          return (
            <Card key={mix.id} className="health-mix-card">
              <CardHeader>
                <CardTitle>{mix.itemName} mix</CardTitle>
                <CardDescription>
                  {saved ? `${mixLabel(saved)} · ` : ""}
                  {mix.remainingMg.toFixed(2)} mg left · {mix.daysSinceMixed}{" "}
                  days since mixed
                  {mix.beyondUseOn
                    ? ` · beyond-use ${formatDisplayDate(mix.beyondUseOn)}`
                    : ""}
                  {mix.low ? " · few doses left" : ""}
                </CardDescription>
              </CardHeader>
            </Card>
          );
        })}
    </div>
  );
}

function doseDetail(dose: Today["doses"][number]) {
  return dose.occurrence.amount && dose.occurrence.unit
    ? `${dose.occurrence.amount} ${dose.occurrence.unit}`
    : "No planned amount";
}

function doseStatusLabel(
  status: Today["doses"][number]["occurrence"]["status"],
) {
  if (status === "done") return "Taken";
  if (status === "skipped") return "Skipped";
  if (status === "missed") return "Missed";
  return "Due";
}
