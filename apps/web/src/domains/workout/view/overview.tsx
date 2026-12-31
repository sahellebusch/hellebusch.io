import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { HouseholdCalendarEntry } from "@house/contract";
import { Button } from "@house/ui/components/button";
import { Calendar } from "@house/ui/components/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { repository } from "../../../model";
import { workoutKeys } from "../model";
import { ActivityLogDialog } from "./activity-log";
import { StartWorkoutDialog } from "./start-dialog";
import {
  dateFromIso,
  formatDisplayDate,
  isoFromDate,
  monthRange,
} from "./format";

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
  const [month, setMonth] = useState(() => new Date());
  const range = monthRange(month);
  const calendar = useQuery({
    queryKey: workoutKeys.calendar(sessionKey, range.from, range.to),
    queryFn: () =>
      repo.listHouseholdCalendar({ from: range.from, to: range.to }),
  });
  const [selected, setSelected] = useState<Date | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [logging, setLogging] = useState(false);

  const selectedIso = selected
    ? isoFromDate(selected)
    : (today.data?.date ?? isoFromDate(new Date()));
  const dayEntries = (calendar.data?.entries ?? []).filter(
    (entry) => entry.date === selectedIso,
  );
  const marks = useMemo(() => {
    const byDate = new Map<string, HouseholdCalendarEntry[]>();
    for (const entry of calendar.data?.entries ?? []) {
      const list = byDate.get(entry.date) ?? [];
      list.push(entry);
      byDate.set(entry.date, list);
    }
    const seat1: Date[] = [];
    const seat2: Date[] = [];
    const both: Date[] = [];
    const activity: Date[] = [];
    for (const [date, entries] of byDate) {
      const seats = new Set(entries.map((entry) => entry.seat));
      const parsed = dateFromIso(date);
      if (seats.has(1) && seats.has(2)) both.push(parsed);
      else if (seats.has(1)) seat1.push(parsed);
      else if (seats.has(2)) seat2.push(parsed);
      if (entries.every((entry) => entry.kind === "activity")) {
        activity.push(parsed);
      }
    }
    return { seat1, seat2, both, activity };
  }, [calendar.data?.entries]);

  if (!today.data) {
    return (
      <p>{today.isError ? "Couldn’t load workouts." : "Loading workouts…"}</p>
    );
  }

  const active = today.data.sessions.find(
    (session) => session.status === "in_progress",
  );
  const finishedToday = today.data.sessions.filter(
    (session) => session.status === "done",
  );
  const trainedToday = today.data.sessions.length > 0;

  return (
    <div className="workout-overview">
      <div className="workout-overview-main">
        <Card>
          <CardHeader>
            <CardTitle>This month</CardTitle>
            <CardDescription>
              Colored days show who trained. A split mark means both of you
              logged work.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Calendar
              mode="single"
              month={month}
              onMonthChange={setMonth}
              selected={selected ?? dateFromIso(today.data.date)}
              onSelect={(date) => setSelected(date)}
              modifiers={marks}
              modifiersClassNames={{
                seat1: "workout-day-seat1",
                seat2: "workout-day-seat2",
                both: "workout-day-both",
                activity: "workout-day-activity",
              }}
              className="workout-calendar"
            />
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
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{formatDisplayDate(selectedIso)}</CardTitle>
            <CardDescription>
              {dayEntries.length === 0
                ? "No workouts logged on this day."
                : "Household sessions and activities."}
            </CardDescription>
          </CardHeader>
          <CardContent className="workout-day-list">
            {dayEntries.map((entry) => (
              <div
                key={`${entry.date}-${entry.seat}-${entry.kind}-${entry.title}-${entry.sessionId ?? entry.durationSeconds ?? "activity"}`}
              >
                <strong>{entry.displayName}</strong>
                <p>
                  {entry.title}
                  {entry.kind === "session" && entry.volume != null
                    ? ` · volume ${entry.volume}`
                    : ""}
                  {entry.kind === "activity" && entry.durationSeconds
                    ? ` · ${Math.round(entry.durationSeconds / 60)} min`
                    : ""}
                </p>
                {entry.sessionId && (
                  <Link to={`/workouts/session/${entry.sessionId}/recap`}>
                    Recap
                  </Link>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
      <div className="workout-overview-side">
        <Card>
          <CardHeader>
            <CardTitle>
              {active
                ? "Workout in progress"
                : trainedToday
                  ? "Done for today"
                  : "Ready to train"}
            </CardTitle>
            <CardDescription>
              {active
                ? `${active.routineName} is still open.`
                : trainedToday
                  ? "You already trained today."
                  : "Start a saved routine or log a one-off activity."}
            </CardDescription>
          </CardHeader>
          <CardContent className="workout-actions">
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
              !trainedToday && (
                <Button type="button" onClick={() => setPicking(true)}>
                  Start workout
                </Button>
              )
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setLogging(true)}
            >
              Log activity
            </Button>
          </CardContent>
        </Card>
        {finishedToday.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Finished today</CardTitle>
            </CardHeader>
            <CardContent className="workout-day-list">
              {finishedToday.map((session) => (
                <div key={session.id}>
                  <strong>{session.routineName}</strong>
                  <Link to={`/workouts/session/${session.id}/recap`}>
                    Recap
                  </Link>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>This week</CardTitle>
            <CardDescription>
              {week.data
                ? `${formatDisplayDate(week.data.weekStart)} to ${formatDisplayDate(week.data.weekEnd)}`
                : "Loading this week…"}
            </CardDescription>
          </CardHeader>
          <CardContent className="workout-week-stats">
            {week.data && (
              <>
                <p>
                  <strong>{week.data.frequency}</strong> sessions
                  <span>last week {week.data.priorWeek.frequency}</span>
                </p>
                <p>
                  <strong>{week.data.programVolume}</strong> program volume
                  <span>last week {week.data.priorWeek.programVolume}</span>
                </p>
              </>
            )}
            {today.data.routines.map((routine) => (
              <p key={routine.id}>
                {routine.name}: {routine.completedThisWeek} of{" "}
                {routine.daysPerWeek}
              </p>
            ))}
          </CardContent>
        </Card>
      </div>
      <StartWorkoutDialog
        open={picking}
        onOpenChange={setPicking}
        routines={today.data.routines}
      />
      <ActivityLogDialog
        sessionKey={sessionKey}
        open={logging}
        onOpenChange={setLogging}
      />
    </div>
  );
}
