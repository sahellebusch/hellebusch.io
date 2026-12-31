import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Dumbbell, FlaskConical, Pill } from "lucide-react";
import type { RegimenKind, Today, WorkoutToday } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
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
import { repository } from "../../model";
import { useTodayVm } from "../health/vm/use-today-vm";
import { PreviewCard } from "../health/view/preview";
import { workoutKeys } from "../workout/model";
import { ActivityLogDialog } from "../workout/view/activity-log";
import { formatDisplayDate } from "../workout/view/format";
import { StartWorkoutDialog } from "../workout/view/start-dialog";

export function HouseholdToday({ sessionKey }: { sessionKey: string }) {
  const peptides = useTodayVm(sessionKey, "peptide");
  const supplements = useTodayVm(sessionKey, "supplement");
  const workout = useQuery({
    queryKey: workoutKeys.today(sessionKey),
    queryFn: () => repository(sessionKey).getWorkoutToday({}),
  });
  const [picking, setPicking] = useState(false);
  const [logging, setLogging] = useState(false);
  const date = peptides.today.data?.date ?? supplements.today.data?.date;

  if (!peptides.today.data || !supplements.today.data || !workout.data) {
    const failed =
      peptides.today.isError || supplements.today.isError || workout.isError;
    return <p>{failed ? "Couldn’t load today." : "Loading today…"}</p>;
  }

  return (
    <section className="peptide today">
      <h1>Today</h1>
      <p className="lede">
        {date ? `${formatDisplayDate(date)}. ` : ""}
        Log today’s doses and training.
      </p>
      <CycleBanners kind="peptide" vm={peptides} />
      <CycleBanners kind="supplement" vm={supplements} />
      <div className="today-widgets">
        <DoseWidget kind="peptide" vm={peptides} />
        <DoseWidget kind="supplement" vm={supplements} />
        <WorkoutWidget
          sessionKey={sessionKey}
          today={workout.data}
          picking={picking}
          logging={logging}
          onPick={setPicking}
          onLog={setLogging}
        />
      </div>
    </section>
  );
}

function CycleBanners({
  kind,
  vm,
}: {
  kind: RegimenKind;
  vm: ReturnType<typeof useTodayVm>;
}) {
  const data = vm.today.data as Today;
  return (
    <>
      {vm.error && <p role="alert">{vm.error}</p>}
      {data.banners.map((banner) => (
        <Card key={`${kind}-${banner.cycleName}`} className="banner">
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
    </>
  );
}

function DoseWidget({
  kind,
  vm,
}: {
  kind: RegimenKind;
  vm: ReturnType<typeof useTodayVm>;
}) {
  const data = vm.today.data as Today;
  const isPeptide = kind === "peptide";
  const noun = isPeptide ? "peptide" : "supplement";
  const title = isPeptide ? "Peptides" : "Supplements";
  const cyclesPath = isPeptide ? "/peptides/cycles" : "/supplements/cycles";
  const Icon = isPeptide ? FlaskConical : Pill;
  const dueCount = data.doses.filter(
    (dose) => dose.occurrence.status === "due",
  ).length;

  return (
    <Card className="today-widget" data-domain={kind}>
      <CardHeader>
        <CardTitle className="today-widget-title">
          <span className="today-widget-icon">
            <Icon />
          </span>
          {title}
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
        {!vm.items.length ? (
          <Empty className="border border-dashed p-4">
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
        ) : data.doses.length ? (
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
                    <ItemTitle>{dose.itemName}</ItemTitle>
                    <ItemDescription>
                      {doseDetail(dose, isPeptide)}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions
                    className={
                      due ? "max-sm:basis-full max-sm:justify-end" : undefined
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
    </Card>
  );
}

function WorkoutWidget({
  sessionKey,
  today,
  picking,
  logging,
  onPick,
  onLog,
}: {
  sessionKey: string;
  today: WorkoutToday;
  picking: boolean;
  logging: boolean;
  onPick: (open: boolean) => void;
  onLog: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const active = today.sessions.find(
    (session) => session.status === "in_progress",
  );
  const finished = today.sessions.filter(
    (session) => session.status === "done",
  );
  const nextRoutine = today.routines[0];
  const trainedToday = today.sessions.length > 0;

  return (
    <Card className="today-widget today-workout" data-domain="workout">
      <CardHeader>
        <CardTitle className="today-widget-title">
          <span className="today-widget-icon">
            <Dumbbell />
          </span>
          Workout
        </CardTitle>
        <CardDescription>
          {active
            ? `${active.routineName} is still open`
            : finished.length
              ? `${finished.length} finished today`
              : today.routines.length === 0
                ? "Save a routine to start from here"
                : "Ready to train"}
        </CardDescription>
        {active && (
          <CardAction>
            <Badge>In progress</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {today.routines.length === 0 && !active && finished.length === 0 ? (
          <Empty className="border border-dashed p-4">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Dumbbell />
              </EmptyMedia>
              <EmptyTitle>No routines yet</EmptyTitle>
              <EmptyDescription>
                Save a routine first, then start it from here.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                onClick={() => void navigate({ to: "/workouts/routines" })}
              >
                Open routines
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ItemGroup>
            {active ? (
              <Item variant="outline" size="sm">
                <ItemMedia variant="icon">
                  <Dumbbell />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{active.routineName}</ItemTitle>
                  <ItemDescription>Continue this session</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    size="sm"
                    onClick={() =>
                      void navigate({
                        to: `/workouts/session/${active.id}`,
                      })
                    }
                  >
                    Continue
                  </Button>
                </ItemActions>
              </Item>
            ) : (
              !trainedToday &&
              today.routines.length > 0 && (
                <Item variant="outline" size="sm">
                  <ItemMedia variant="icon">
                    <Dumbbell />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>
                      {today.routines.length === 1 && nextRoutine
                        ? nextRoutine.name
                        : "Start a saved routine"}
                    </ItemTitle>
                    <ItemDescription>
                      {today.routines.length === 1 && nextRoutine
                        ? `${nextRoutine.completedThisWeek} of ${nextRoutine.daysPerWeek} this week`
                        : `${today.routines.length} routines saved`}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Button size="sm" onClick={() => onPick(true)}>
                      Start workout
                    </Button>
                  </ItemActions>
                </Item>
              )
            )}
            {finished.map((session) => (
              <Item key={session.id} variant="muted" size="sm">
                <ItemContent>
                  <ItemTitle>{session.routineName}</ItemTitle>
                  <ItemDescription>Finished today</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    size="sm"
                    variant="outline"
                    render={
                      <Link to={`/workouts/session/${session.id}/recap`} />
                    }
                  >
                    Recap
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        )}
      </CardContent>
      <CardFooter>
        <Button type="button" variant="outline" onClick={() => onLog(true)}>
          Log activity
        </Button>
      </CardFooter>
      <StartWorkoutDialog
        open={picking}
        onOpenChange={onPick}
        routines={today.routines}
      />
      <ActivityLogDialog
        sessionKey={sessionKey}
        open={logging}
        onOpenChange={onLog}
      />
    </Card>
  );
}

function doseDetail(dose: Today["doses"][number], isPeptide: boolean) {
  const amount =
    dose.occurrence.amount && dose.occurrence.unit
      ? `${dose.occurrence.amount} ${dose.occurrence.unit}`
      : "No planned amount";
  if (!isPeptide) return amount;
  const mix = dose.mixLabel ?? "No active mix";
  const draw =
    dose.drawUnits != null ? ` · ${dose.drawUnits.toFixed(1)} U-100 units` : "";
  return `${amount} · ${mix}${draw}`;
}

function doseStatusLabel(
  status: Today["doses"][number]["occurrence"]["status"],
) {
  if (status === "done") return "Taken";
  if (status === "skipped") return "Skipped";
  if (status === "missed") return "Missed";
  return "Due";
}
