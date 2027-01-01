import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Dumbbell } from "lucide-react";
import type { HouseholdCalendarEntry, WorkoutRoutine } from "@house/contract";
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
  ItemTitle,
} from "@house/ui/components/item";
import { repository } from "../../../model";
import { workoutKeys } from "../model";
import {
  dateFromIso,
  formatDisplayDate,
  formatPlan,
  isoFromDate,
  monthRange,
} from "./format";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

function formatMonthDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(year, month - 1, day));
}

function formatMonthLabel(month: Date) {
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(month);
}

function monthWeeks(month: Date) {
  const range = monthRange(month);
  const days: Date[] = [];
  const cursor = dateFromIso(range.from);
  const end = dateFromIso(range.to);
  while (cursor <= end) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  const weeks: Date[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(days.slice(index, index + 7));
  }
  return weeks;
}

function routineExercises(routine: WorkoutRoutine) {
  return routine.groups.flatMap((group) => group.exercises);
}

function dayMarks(entries: HouseholdCalendarEntry[]) {
  const seats = new Set(entries.map((entry) => entry.seat));
  return {
    seat1: seats.has(1),
    seat2: seats.has(2),
    activity:
      entries.length > 0 && entries.every((entry) => entry.kind === "activity"),
  };
}

export function OverviewView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const navigate = useNavigate();
  const today = useQuery({
    queryKey: workoutKeys.today(sessionKey),
    queryFn: () => repo.getWorkoutToday({}),
  });
  const week = useQuery({
    queryKey: workoutKeys.week(sessionKey),
    queryFn: () => repo.getWeeklyRecap({}),
  });
  const routines = useQuery({
    queryKey: workoutKeys.routines(sessionKey),
    queryFn: () => repo.listRoutines({}),
  });
  const [month, setMonth] = useState(() => new Date());
  const range = monthRange(month);
  const calendar = useQuery({
    queryKey: workoutKeys.calendar(sessionKey, range.from, range.to),
    queryFn: () =>
      repo.listHouseholdCalendar({ from: range.from, to: range.to }),
  });
  const [selected, setSelected] = useState<Date | undefined>(undefined);

  const selectedIso = selected
    ? isoFromDate(selected)
    : (today.data?.date ?? isoFromDate(new Date()));
  const entriesByDate = useMemo(() => {
    const byDate = new Map<string, HouseholdCalendarEntry[]>();
    for (const entry of calendar.data?.entries ?? []) {
      const list = byDate.get(entry.date) ?? [];
      list.push(entry);
      byDate.set(entry.date, list);
    }
    return byDate;
  }, [calendar.data?.entries]);
  const dayEntries = entriesByDate.get(selectedIso) ?? [];
  const weeks = useMemo(() => monthWeeks(month), [month]);

  if (!today.data) {
    return (
      <p>{today.isError ? "Couldn’t load workouts." : "Loading workouts…"}</p>
    );
  }

  const active = today.data.sessions.find(
    (session) => session.status === "in_progress",
  );
  const trainedToday = today.data.sessions.length > 0;
  const nextRoutine = today.data.routines[0];
  const nextRoutineDetail = (routines.data?.items ?? []).find(
    (routine) => routine.id === nextRoutine?.id,
  );
  const weekRoutine = today.data.routines[0];
  const selectedIsToday = selectedIso === today.data.date;
  const showUpNext =
    dayEntries.length === 0 && Boolean(nextRoutine) && selectedIsToday;

  return (
    <div className="workout-overview">
      <div className="workout-overview-main">
        <Card className="workout-overview-card">
          <CardHeader className="workout-overview-head">
            <div>
              <CardTitle>This month</CardTitle>
              <CardDescription>
                Select any day to inspect or log a session.
              </CardDescription>
            </div>
            <div className="workout-month-nav">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Previous month"
                onClick={() =>
                  setMonth(
                    new Date(month.getFullYear(), month.getMonth() - 1, 1),
                  )
                }
              >
                <ChevronLeft />
              </Button>
              <span>{formatMonthLabel(month)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Next month"
                onClick={() =>
                  setMonth(
                    new Date(month.getFullYear(), month.getMonth() + 1, 1),
                  )
                }
              >
                <ChevronRight />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <table className="workout-calendar">
              <caption className="sr-only">Workout calendar</caption>
              <thead>
                <tr>
                  {WEEKDAYS.map((label) => (
                    <th key={label} className="workout-calendar-weekday">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr key={isoFromDate(week[0] ?? month)}>
                    {week.map((day) => {
                      const iso = isoFromDate(day);
                      const outside = day.getMonth() !== month.getMonth();
                      const selectedDay = iso === selectedIso;
                      const marks = dayMarks(entriesByDate.get(iso) ?? []);
                      const marked =
                        marks.seat1 || marks.seat2 || marks.activity;
                      return (
                        <td key={iso}>
                          <button
                            type="button"
                            className="workout-calendar-day"
                            data-outside={outside || undefined}
                            data-marked={marked || undefined}
                            data-selected={selectedDay || undefined}
                            aria-pressed={selectedDay}
                            aria-label={formatDisplayDate(iso)}
                            onClick={() => {
                              setSelected(day);
                              if (outside) {
                                setMonth(
                                  new Date(
                                    day.getFullYear(),
                                    day.getMonth(),
                                    1,
                                  ),
                                );
                              }
                            }}
                          >
                            <span>{day.getDate()}</span>
                            {selectedDay ? null : (
                              <span
                                className="workout-day-dots"
                                aria-hidden="true"
                              >
                                {marks.seat1 ? (
                                  <span className="workout-swatch seat1" />
                                ) : null}
                                {marks.seat2 ? (
                                  <span className="workout-swatch seat2" />
                                ) : null}
                                {marks.activity &&
                                !marks.seat1 &&
                                !marks.seat2 ? (
                                  <span className="workout-swatch activity" />
                                ) : null}
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="workout-legend">
              {(calendar.data?.members ?? []).map((member) => (
                <li key={member.seat}>
                  <span
                    className={
                      member.seat === 1
                        ? "workout-swatch seat1"
                        : "workout-swatch seat2"
                    }
                  />
                  {member.displayName}
                </li>
              ))}
              <li>
                <span className="workout-swatch activity" />
                Activity only
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
      <div className="workout-overview-side">
        <Card className="workout-overview-card">
          <CardHeader className="workout-overview-head workout-overview-head-row">
            <CardTitle>This week</CardTitle>
            <CardDescription>
              {week.data
                ? `${formatMonthDay(week.data.weekStart)} – ${formatMonthDay(week.data.weekEnd)}`
                : "Loading this week…"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {week.data ? (
              <div className="workout-week-tiles">
                <div className="workout-week-tile">
                  <strong>{week.data.frequency}</strong>
                  <span>Sessions (prev {week.data.priorWeek.frequency})</span>
                </div>
                {weekRoutine ? (
                  <div className="workout-week-tile">
                    <strong>
                      {weekRoutine.completedThisWeek} of{" "}
                      {weekRoutine.daysPerWeek}
                    </strong>
                    <span>{weekRoutine.name} goal</span>
                  </div>
                ) : (
                  <div className="workout-week-tile">
                    <strong>{week.data.programVolume}</strong>
                    <span>Program volume</span>
                  </div>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
        <Card className="workout-overview-card">
          <CardHeader className="workout-overview-head">
            <div>
              <CardTitle>{formatDisplayDate(selectedIso)}</CardTitle>
              <CardDescription>
                {dayEntries.length === 0
                  ? selectedIsToday
                    ? "No workouts logged today"
                    : "No workouts logged on this day."
                  : "Household sessions and activities."}
              </CardDescription>
            </div>
            {showUpNext ? (
              <span className="workout-up-next-badge">Up next</span>
            ) : null}
          </CardHeader>
          <CardContent>
            {dayEntries.length === 0 ? (
              showUpNext && nextRoutine ? (
                <div className="workout-up-next">
                  <div className="workout-up-next-head">
                    <p className="workout-up-next-title">{nextRoutine.name}</p>
                    <span>
                      {nextRoutineDetail
                        ? `${routineExercises(nextRoutineDetail).length} exercises`
                        : `${nextRoutine.completedThisWeek} of ${nextRoutine.daysPerWeek} this week`}
                    </span>
                  </div>
                  {nextRoutineDetail ? (
                    <ul className="workout-up-next-list">
                      {routineExercises(nextRoutineDetail).map((exercise) => (
                        <li key={exercise.id}>
                          <span>{exercise.name}</span>
                          <span>
                            {exercise.plannedSets} × {formatPlan(exercise)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <Empty className="border border-dashed p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Dumbbell />
                    </EmptyMedia>
                    <EmptyTitle>Nothing logged</EmptyTitle>
                    <EmptyDescription>
                      No household sessions or activities on this day.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )
            ) : (
              <ItemGroup>
                {dayEntries.map((entry) => (
                  <Item
                    key={`${entry.date}-${entry.seat}-${entry.kind}-${entry.title}-${entry.sessionId ?? entry.durationSeconds ?? "activity"}`}
                    variant="outline"
                    size="sm"
                  >
                    <ItemContent>
                      <ItemTitle>{entry.displayName}</ItemTitle>
                      <ItemDescription>
                        {entry.title}
                        {entry.kind === "session" && entry.volume != null
                          ? ` · volume ${entry.volume}`
                          : ""}
                        {entry.kind === "activity" && entry.durationSeconds
                          ? ` · ${Math.round(entry.durationSeconds / 60)} min`
                          : ""}
                      </ItemDescription>
                    </ItemContent>
                    {entry.sessionId && (
                      <ItemActions>
                        <Button
                          size="sm"
                          variant="outline"
                          render={
                            <Link
                              to={`/workouts/session/${entry.sessionId}/recap`}
                            />
                          }
                        >
                          Recap
                        </Button>
                      </ItemActions>
                    )}
                  </Item>
                ))}
              </ItemGroup>
            )}
          </CardContent>
          {active || (showUpNext && nextRoutine && !trainedToday) ? (
            <div className="workout-overview-foot">
              {active ? (
                <Button
                  type="button"
                  onClick={() =>
                    void navigate({ to: `/workouts/session/${active.id}` })
                  }
                >
                  Continue
                </Button>
              ) : nextRoutine ? (
                <Button
                  type="button"
                  onClick={() =>
                    void navigate({ to: `/workouts/start/${nextRoutine.id}` })
                  }
                >
                  Start this routine
                </Button>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
