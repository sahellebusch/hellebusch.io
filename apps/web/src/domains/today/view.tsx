import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Dumbbell, FlaskConical, Pill } from "lucide-react";
import type {
  Cycle,
  Item,
  Mix,
  RegimenKind,
  Today,
  WorkoutToday,
} from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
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
  Item as DoseItem,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@house/ui/components/item";
import { repository } from "../../model";
import { healthKeys } from "../health/model";
import {
  formatPullInstruction,
  isPeptideDoseUnit,
  mixLabel,
  pickActiveMix,
  syringeUnitsForDose,
} from "../health/syringe-units";
import { useTodayVm } from "../health/vm/use-today-vm";
import { PeptideDoseCopy } from "../health/view/peptide-draw";
import { PreviewCard } from "../health/view/preview";
import { TodayChoresWidget } from "../chores/view/today-widget";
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
  const peptideCycles = useQuery({
    queryKey: healthKeys.cycles("peptide", sessionKey),
    queryFn: () => repository(sessionKey).listCycles({ kind: "peptide" }),
  });
  const supplementCycles = useQuery({
    queryKey: healthKeys.cycles("supplement", sessionKey),
    queryFn: () => repository(sessionKey).listCycles({ kind: "supplement" }),
  });
  const [picking, setPicking] = useState(false);
  const [logging, setLogging] = useState(false);
  const date = peptides.today.data?.date ?? supplements.today.data?.date;
  const dueCount =
    (peptides.today.data?.doses.filter(
      (dose) => dose.occurrence.status === "due",
    ).length ?? 0) +
    (supplements.today.data?.doses.filter(
      (dose) => dose.occurrence.status === "due",
    ).length ?? 0);

  if (!peptides.today.data || !supplements.today.data || !workout.data) {
    const failed =
      peptides.today.isError || supplements.today.isError || workout.isError;
    return <p>{failed ? "Couldn’t load today." : "Loading today…"}</p>;
  }

  return (
    <section className="peptide today">
      <div className="today-hero">
        <div>
          <h1>Today</h1>
          <p className="lede">
            {date ? `${formatDisplayDate(date)} · ` : ""}
            Log today’s doses, training, and household chores.
          </p>
        </div>
        <Button variant="outline" render={<Link to="/chat" />}>
          Ask assistant
        </Button>
      </div>
      <CycleBanners kind="peptide" vm={peptides} />
      <CycleBanners kind="supplement" vm={supplements} />
      <section className="today-section">
        <div className="today-section-head">
          <h2>Daily protocols</h2>
          <span>
            {dueCount === 0 ? "0 due today" : `${dueCount} due today`}
          </span>
        </div>
        <div className="today-widgets">
          <DoseWidget
            kind="peptide"
            vm={peptides}
            cycles={peptideCycles.data?.items ?? []}
            mixes={peptides.mixes}
            today={peptides.today.data.date}
          />
          <DoseWidget
            kind="supplement"
            vm={supplements}
            cycles={supplementCycles.data?.items ?? []}
          />
        </div>
      </section>
      <section className="today-section">
        <div className="today-section-head">
          <h2>Training</h2>
          <Link to="/workouts" className="today-section-link">
            View calendar
          </Link>
        </div>
        <WorkoutWidget
          sessionKey={sessionKey}
          today={workout.data}
          picking={picking}
          logging={logging}
          onPick={setPicking}
          onLog={setLogging}
        />
      </section>
      <TodayChoresWidget sessionKey={sessionKey} />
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
  cycles,
  mixes = [],
  today,
}: {
  kind: RegimenKind;
  vm: ReturnType<typeof useTodayVm>;
  cycles: Cycle[];
  mixes?: Mix[];
  today?: string;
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
      <CardHeader className="today-widget-head">
        <CardTitle className="today-widget-title">
          <span className="today-widget-icon">
            <Icon />
          </span>
          {title}
        </CardTitle>
        <CardDescription>
          {dueCount === 0
            ? "None due today"
            : `${dueCount} ${dueCount === 1 ? "dose" : "doses"} left`}
        </CardDescription>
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
                <DoseItem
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
                        <ItemDescription>{doseDetail(dose)}</ItemDescription>
                      </>
                    )}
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
                </DoseItem>
              );
            })}
          </ItemGroup>
        ) : (
          <SavedItems
            items={vm.items}
            cycles={cycles}
            mixes={mixes}
            today={today}
            noun={noun}
            isPeptide={isPeptide}
          />
        )}
      </CardContent>
      <footer className="today-widget-footer">
        {isPeptide ? (
          <Button variant="outline" render={<Link to="/peptides/calculator" />}>
            Open calculator
          </Button>
        ) : (
          <Button variant="outline" render={<Link to={cyclesPath} />}>
            Manage stack
          </Button>
        )}
        <Button render={<Link to={cyclesPath} />}>
          {isPeptide ? "Manage peptides" : "Manage supplements"}
        </Button>
      </footer>
    </Card>
  );
}

function SavedItems({
  items,
  cycles,
  mixes,
  today,
  noun,
  isPeptide,
}: {
  items: Item[];
  cycles: Cycle[];
  mixes: Mix[];
  today?: string;
  noun: string;
  isPeptide: boolean;
}) {
  const activeCycles = cycles.filter(
    (cycle) => !cycle.end || cycle.end >= new Date().toISOString().slice(0, 10),
  );
  const date = today ?? new Date().toISOString().slice(0, 10);
  return (
    <div className="today-saved">
      {items.slice(0, 3).map((item) => {
        const cycle = activeCycles.find((entry) => entry.item === item.name);
        const amount = cycle?.dose ?? item.defaultAmount;
        const unit = cycle?.unit ?? item.unit;
        const mix = isPeptide ? pickActiveMix(mixes, item.id, date) : undefined;
        const units =
          mix && isPeptideDoseUnit(unit)
            ? syringeUnitsForDose({ mix, dose: amount, doseUnit: unit })
            : null;
        return (
          <div key={item.id} className="today-saved-row">
            <div className="today-saved-copy">
              <p>{item.name}</p>
              <small>
                {cycle
                  ? formatCycleWhen(cycle)
                  : `${item.defaultAmount} ${item.unit}`}
                {isPeptide ? ` · ${mix ? mixLabel(mix) : "No mix saved"}` : ""}
              </small>
              {isPeptide && (
                <p
                  className={
                    units != null
                      ? "today-pull"
                      : "today-pull today-pull-missing"
                  }
                >
                  {units != null
                    ? formatPullInstruction(units)
                    : "Units need a saved mix"}
                </p>
              )}
            </div>
            <span className="today-mono">
              {amount} {unit}
            </span>
          </div>
        );
      })}
      <p className="lede">
        {activeCycles.length === 0
          ? `No active ${noun} reminders. Resume a stack or log from the ${noun} screens.`
          : `No ${noun} doses are scheduled for today. You can still manage the stack.`}
      </p>
    </div>
  );
}

function formatCycleWhen(cycle: Cycle) {
  const when =
    cycle.pattern === "daily"
      ? "Daily"
      : "every" in cycle.pattern
        ? `Every ${cycle.pattern.every} days`
        : cycle.pattern.days.join(" / ");
  const time = cycle.times[0];
  if (!time) return when;
  const hour = Number(time.slice(0, 2));
  const part = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  return `${when} · ${part}`;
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
  const week = useQuery({
    queryKey: workoutKeys.week(sessionKey),
    queryFn: () => repository(sessionKey).getWeeklyRecap({}),
  });
  const routines = useQuery({
    queryKey: workoutKeys.routines(sessionKey),
    queryFn: () => repository(sessionKey).listRoutines({}),
  });
  const active = today.sessions.find(
    (session) => session.status === "in_progress",
  );
  const finished = today.sessions.filter(
    (session) => session.status === "done",
  );
  const nextRoutine = today.routines[0];
  const nextRoutineDetail = (routines.data?.items ?? []).find(
    (routine) => routine.id === nextRoutine?.id,
  );
  const exerciseCount =
    nextRoutineDetail?.groups.reduce(
      (sum, group) => sum + group.exercises.length,
      0,
    ) ?? 0;
  const trainedToday = today.sessions.length > 0;
  const weekDone = today.routines.reduce(
    (sum, routine) => sum + routine.completedThisWeek,
    0,
  );
  const weekGoal = today.routines.reduce(
    (sum, routine) => sum + routine.daysPerWeek,
    0,
  );
  const lastSession = [...(week.data?.sessions ?? [])].sort((left, right) =>
    right.performedOn.localeCompare(left.performedOn),
  )[0];

  return (
    <Card className="today-widget today-workout" data-domain="workout">
      <CardHeader className="today-widget-head">
        <CardTitle className="today-widget-title">
          <span className="today-widget-icon">
            <Dumbbell />
          </span>
          {active?.routineName ?? nextRoutine?.name ?? "Workout"}
        </CardTitle>
        <CardDescription>
          {weekGoal
            ? `${weekDone} of ${weekGoal} this week`
            : active
              ? `${active.routineName} is still open`
              : finished.length
                ? `${finished.length} finished today`
                : today.routines.length === 0
                  ? "Save a routine to start from here"
                  : "Ready to train"}
        </CardDescription>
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
          <>
            <div className="today-training-grid">
              <div className="today-training-stat">
                <span>Routine</span>
                <strong>
                  {active?.routineName ?? nextRoutine?.name ?? "Saved routines"}
                </strong>
                <small>
                  {exerciseCount
                    ? `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}`
                    : `${today.routines.length} ${today.routines.length === 1 ? "routine" : "routines"} saved`}
                </small>
              </div>
              <div className="today-training-stat">
                <span>This week</span>
                <strong>
                  {week.data?.frequency ?? weekDone}{" "}
                  {(week.data?.frequency ?? weekDone) === 1
                    ? "session"
                    : "sessions"}
                </strong>
                <small>
                  {weekGoal ? `${weekGoal} planned` : "No weekly goal yet"}
                </small>
              </div>
              <div className="today-training-stat">
                <span>Last session</span>
                <strong>
                  {lastSession
                    ? formatDisplayDate(lastSession.performedOn)
                    : active
                      ? "In progress"
                      : "None yet"}
                </strong>
                <small>
                  {lastSession
                    ? lastSession.routineName
                    : finished.length
                      ? `${finished.length} finished today`
                      : "No session finished yet"}
                </small>
              </div>
            </div>
            {(active || finished.length > 0) && (
              <ItemGroup>
                {active ? (
                  <DoseItem variant="outline" size="sm">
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
                  </DoseItem>
                ) : null}
                {finished.map((session) => (
                  <DoseItem key={session.id} variant="muted" size="sm">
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
                  </DoseItem>
                ))}
              </ItemGroup>
            )}
          </>
        )}
      </CardContent>
      <footer className="today-widget-footer">
        <Button type="button" variant="outline" onClick={() => onLog(true)}>
          Log activity
        </Button>
        {active ? (
          <Button
            type="button"
            onClick={() =>
              void navigate({ to: `/workouts/session/${active.id}` })
            }
          >
            Continue
          </Button>
        ) : (
          <Button
            type="button"
            disabled={today.routines.length === 0 || trainedToday}
            onClick={() => onPick(true)}
          >
            Start workout
          </Button>
        )}
      </footer>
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
