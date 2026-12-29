import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  EffortKind,
  Preview,
  WorkoutSession,
  WorkoutSuggestion,
} from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { Field, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@house/ui/components/table";
import { PreviewCard } from "../../health/view/preview";
import { repository } from "../../../model";
import { workoutKeys } from "../model";
import { ActivityLogForm } from "./activity-log";
import { RecordCelebration } from "./celebration";

export function WorkoutWorkspace({ sessionKey }: { sessionKey: string }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (path.startsWith("/workouts/session/") && path.endsWith("/recap")) {
    return <RecapView sessionKey={sessionKey} id={path.split("/")[3] ?? ""} />;
  }
  if (path.startsWith("/workouts/session/")) {
    return (
      <LiveSessionView sessionKey={sessionKey} id={path.split("/")[3] ?? ""} />
    );
  }
  if (path.startsWith("/workouts/start/")) {
    return (
      <StartView sessionKey={sessionKey} routineId={path.split("/")[3] ?? ""} />
    );
  }
  if (path.startsWith("/workouts/suggestion/")) {
    return (
      <SuggestionView sessionKey={sessionKey} id={path.split("/")[3] ?? ""} />
    );
  }
  if (path === "/workouts/routines")
    return <RoutinesView sessionKey={sessionKey} />;
  if (path === "/workouts/exercises") {
    return <ExercisesView sessionKey={sessionKey} />;
  }
  if (path === "/workouts/history")
    return <HistoryView sessionKey={sessionKey} />;
  if (path === "/workouts/week") return <WeekView sessionKey={sessionKey} />;
  return <TodayView sessionKey={sessionKey} />;
}

function TodayView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const navigate = useNavigate();
  const today = useQuery({
    queryKey: workoutKeys.today(sessionKey),
    queryFn: () => repo.getWorkoutToday({}),
  });
  const [logging, setLogging] = useState(false);
  if (!today.data) {
    return (
      <p>{today.isError ? "Couldn’t load workouts." : "Loading workouts…"}</p>
    );
  }
  return (
    <section className="workout">
      <h1>Workouts</h1>
      <p className="lede">Today’s program sessions and one-off activities.</p>
      <div className="workout-actions">
        <Button type="button" onClick={() => setLogging((value) => !value)}>
          Log activity
        </Button>
        <Link to="/workouts/week">This week</Link>
      </div>
      {logging && (
        <ActivityLogForm
          sessionKey={sessionKey}
          onSaved={() => setLogging(false)}
        />
      )}
      {today.data.sessions.length === 0 ? (
        <p>No workout started today. Start any saved routine.</p>
      ) : (
        today.data.sessions.map((session) => (
          <Card key={session.id}>
            <CardHeader>
              <CardTitle>{session.routineName}</CardTitle>
            </CardHeader>
            <CardContent>
              <Badge>{session.status}</Badge>
              {session.status === "in_progress" ? (
                <Button
                  type="button"
                  onClick={() =>
                    void navigate({ to: `/workouts/session/${session.id}` })
                  }
                >
                  Continue
                </Button>
              ) : (
                <Link to={`/workouts/session/${session.id}/recap`}>Recap</Link>
              )}
            </CardContent>
          </Card>
        ))
      )}
      <h2>Routines</h2>
      {today.data.routines.map((routine) => (
        <Card key={routine.id}>
          <CardHeader>
            <CardTitle>{routine.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <p>
              {routine.completedThisWeek} of {routine.daysPerWeek} this week
            </p>
            <Button
              type="button"
              onClick={() =>
                void navigate({ to: `/workouts/start/${routine.id}` })
              }
            >
              Start
            </Button>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

function StartView({
  sessionKey,
  routineId,
}: {
  sessionKey: string;
  routineId: string;
}) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setPending(true);
    setError("");
    void repository(sessionKey)
      .startSession({ routineId })
      .then((session) => {
        if (!cancelled) {
          void navigate({ to: `/workouts/session/${session.id}` });
        }
      })
      .catch((cause: unknown) => {
        const message =
          cause instanceof Error
            ? cause.message
            : "Could not start this workout.";
        if (!message.includes("Review volume suggestions")) {
          if (!cancelled) {
            setPending(false);
            setError(message);
          }
          return;
        }
        void repository(sessionKey)
          .suggestProgression({ routineId })
          .then((suggestion) => {
            if (!cancelled) {
              void navigate({ to: `/workouts/suggestion/${suggestion.id}` });
            }
          })
          .catch((suggestCause: unknown) => {
            if (!cancelled) {
              setPending(false);
              setError(
                suggestCause instanceof Error
                  ? suggestCause.message
                  : "Could not generate workout suggestions. Nothing was started.",
              );
            }
          });
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, routineId, sessionKey]);
  return (
    <section className="workout">
      <h1>Starting workout</h1>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <Button
            type="button"
            onClick={() => {
              setPending(true);
              setError("");
              void repository(sessionKey)
                .startSession({ routineId })
                .then((session) => {
                  void navigate({ to: `/workouts/session/${session.id}` });
                })
                .catch((cause: unknown) => {
                  const message =
                    cause instanceof Error
                      ? cause.message
                      : "Could not start this workout.";
                  if (!message.includes("Review volume suggestions")) {
                    setPending(false);
                    setError(message);
                    return;
                  }
                  void repository(sessionKey)
                    .suggestProgression({ routineId })
                    .then((suggestion) => {
                      void navigate({
                        to: `/workouts/suggestion/${suggestion.id}`,
                      });
                    })
                    .catch((suggestCause: unknown) => {
                      setPending(false);
                      setError(
                        suggestCause instanceof Error
                          ? suggestCause.message
                          : "Could not generate workout suggestions. Nothing was started.",
                      );
                    });
                });
            }}
          >
            Try again
          </Button>
        </>
      ) : pending ? (
        <p>Opening this routine…</p>
      ) : null}
      <Link to="/workouts/today">Back to today</Link>
    </section>
  );
}

function SuggestionView({
  sessionKey,
  id,
}: {
  sessionKey: string;
  id: string;
}) {
  const repo = repository(sessionKey);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const suggestion = useQuery({
    queryKey: workoutKeys.suggestion(sessionKey, id),
    queryFn: () => repo.getSuggestion({ id }),
  });
  const [draft, setDraft] = useState<WorkoutSuggestion["groups"]>();
  const groups = draft ?? suggestion.data?.groups;
  const accept = useMutation({
    mutationFn: () =>
      repo.acceptSuggestion({
        id,
        groups: groups?.map((group) => ({
          kind: group.kind,
          exercises: group.exercises.map(
            ({ rationale: _, ...exercise }) => exercise,
          ),
        })),
      }),
    onSuccess: async (session) => {
      await cache.invalidateQueries({ queryKey: ["workout"] });
      void navigate({ to: `/workouts/session/${session.id}` });
    },
  });
  const discard = useMutation({
    mutationFn: () => repo.discardSuggestion({ id }),
    onSuccess: () => void navigate({ to: "/workouts/today" }),
  });
  if (!suggestion.data || !groups) {
    return <p>Loading suggestion…</p>;
  }
  return (
    <section className="workout">
      <h1>Review {suggestion.data.routineName}</h1>
      <p className="lede">
        Compare the current plan with the suggested sets, reps, and load. Edit
        any number, then accept to start.
      </p>
      {groups.map((group, groupIndex) => (
        <Card
          key={`${group.kind}-${group.exercises.map((item) => item.exerciseId).join("-")}`}
        >
          <CardHeader>
            <CardTitle>
              {group.kind === "superset" ? "Superset" : "Straight set"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {group.exercises.map((exercise, exerciseIndex) => {
              const current =
                suggestion.data.current[groupIndex]?.exercises[exerciseIndex];
              return (
                <div key={exercise.exerciseId} className="workout-suggest-row">
                  <strong>{exercise.name}</strong>
                  <p>
                    Current {current?.plannedWarmupSets ?? 0} warm-up ·{" "}
                    {current?.plannedSets}×{formatPlan(current)} @{" "}
                    {current?.plannedLoad ?? "not set"} {current?.loadUnit}
                  </p>
                  <Field>
                    <FieldLabel>Warm-up sets</FieldLabel>
                    <Input
                      type="number"
                      value={exercise.plannedWarmupSets}
                      onChange={(event) =>
                        setDraft(
                          patchExercise(groups, groupIndex, exerciseIndex, {
                            plannedWarmupSets: Number(event.target.value),
                          }),
                        )
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Working sets</FieldLabel>
                    <Input
                      type="number"
                      value={exercise.plannedSets}
                      onChange={(event) =>
                        setDraft(
                          patchExercise(groups, groupIndex, exerciseIndex, {
                            plannedSets: Number(event.target.value),
                          }),
                        )
                      }
                    />
                  </Field>
                  {exercise.untilFailure ? (
                    <p>until failure</p>
                  ) : exercise.effortKind === "hold" ? (
                    <Field>
                      <FieldLabel>Hold seconds</FieldLabel>
                      <Input
                        type="number"
                        value={exercise.plannedHoldSeconds ?? ""}
                        onChange={(event) =>
                          setDraft(
                            patchExercise(groups, groupIndex, exerciseIndex, {
                              plannedHoldSeconds: Number(event.target.value),
                            }),
                          )
                        }
                      />
                    </Field>
                  ) : (
                    <Field>
                      <FieldLabel>Reps</FieldLabel>
                      <Input
                        type="number"
                        value={exercise.plannedReps ?? ""}
                        onChange={(event) =>
                          setDraft(
                            patchExercise(groups, groupIndex, exerciseIndex, {
                              plannedReps: Number(event.target.value),
                            }),
                          )
                        }
                      />
                    </Field>
                  )}
                  <Field>
                    <FieldLabel>Load</FieldLabel>
                    <Input
                      type="number"
                      value={exercise.plannedLoad}
                      onChange={(event) =>
                        setDraft(
                          patchExercise(groups, groupIndex, exerciseIndex, {
                            plannedLoad: Number(event.target.value),
                          }),
                        )
                      }
                    />
                  </Field>
                  {exercise.rationale && <p>{exercise.rationale}</p>}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}
      <div className="workout-actions">
        <Button
          type="button"
          disabled={accept.isPending}
          onClick={() => accept.mutate()}
        >
          Accept and start
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={discard.isPending}
          onClick={() => discard.mutate()}
        >
          Discard
        </Button>
      </div>
    </section>
  );
}

function patchExercise(
  groups: WorkoutSuggestion["groups"],
  groupIndex: number,
  exerciseIndex: number,
  patch: Partial<WorkoutSuggestion["groups"][number]["exercises"][number]>,
) {
  return groups.map((group, currentGroup) =>
    currentGroup !== groupIndex
      ? group
      : {
          ...group,
          exercises: group.exercises.map((exercise, currentExercise) =>
            currentExercise !== exerciseIndex
              ? exercise
              : { ...exercise, ...patch },
          ),
        },
  );
}

function LiveSessionView({
  sessionKey,
  id,
}: {
  sessionKey: string;
  id: string;
}) {
  const repo = repository(sessionKey);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const session = useQuery({
    queryKey: workoutKeys.session(sessionKey, id),
    queryFn: () => repo.getSession({ id }),
  });
  const [celebration, setCelebration] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [restLeft, setRestLeft] = useState<number | null>(null);
  const [restPaused, setRestPaused] = useState(false);
  const data = session.data;

  useEffect(() => {
    if (restLeft === null || restPaused) return;
    if (restLeft <= 0) {
      setRestLeft(null);
      return;
    }
    const timer = window.setTimeout(() => setRestLeft(restLeft - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [restLeft, restPaused]);

  const log = useMutation({
    mutationFn: (input: {
      groupId: string;
      exerciseId: string;
      setKind: "warmup" | "working";
      reps?: number;
      holdSeconds?: number;
      load: number;
      loadUnit: "lb" | "kg";
      restSeconds: number;
    }) =>
      repo.logSet({
        sessionId: id,
        groupId: input.groupId,
        exerciseId: input.exerciseId,
        setKind: input.setKind,
        ...(input.reps != null ? { reps: input.reps } : {}),
        ...(input.holdSeconds != null
          ? { holdSeconds: input.holdSeconds }
          : {}),
        load: input.load,
        loadUnit: input.loadUnit,
      }),
    onSuccess: async (result, input) => {
      cache.setQueryData(workoutKeys.session(sessionKey, id), result.session);
      if (result.records[0]) {
        setCelebration(
          `${result.records[0].exerciseName ?? "Session"} volume ${result.records[0].value}`,
        );
      }
      setRestPaused(false);
      setRestLeft(input.restSeconds);
    },
  });

  const finalize = useMutation({
    mutationFn: () => repo.finalizeSession({ id }),
    onSuccess: async (result) => {
      await cache.invalidateQueries({ queryKey: ["workout"] });
      if (result.records[0]) {
        setCelebration(`Session volume ${result.records[0].value}`);
      }
      if (result.preview) {
        setPreview(result.preview);
        return;
      }
      void navigate({ to: `/workouts/session/${id}/recap` });
    },
  });
  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: async () => {
      setPreview(undefined);
      await cache.invalidateQueries({ queryKey: ["workout"] });
      void navigate({ to: `/workouts/session/${id}/recap` });
    },
  });

  if (!data) return <p>Loading session…</p>;
  return (
    <section className="workout">
      {celebration && (
        <RecordCelebration
          message={celebration}
          onDone={() => setCelebration(undefined)}
        />
      )}
      <h1>{data.routineName}</h1>
      <p className="lede">
        Log warm-up and working sets. Rest timers stay on this screen.
      </p>
      {preview && (
        <PreviewCard
          preview={preview}
          busy={decide.isPending}
          onConfirm={() => decide.mutate(true)}
          onCancel={() => decide.mutate(false)}
        />
      )}
      {restLeft !== null && (
        <div className="workout-rest" role="timer">
          <strong>Rest {restLeft}s</strong>
          <Button
            type="button"
            variant="outline"
            onClick={() => setRestPaused((v) => !v)}
          >
            {restPaused ? "Resume" : "Pause"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setRestLeft((v) => (v ?? 0) + 15)}
          >
            +15s
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setRestLeft(null)}
          >
            Skip
          </Button>
        </div>
      )}
      {data.groups.map((group) => (
        <Card key={group.id}>
          <CardHeader>
            <CardTitle>
              {group.kind === "superset" ? "Superset" : "Exercise"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {group.exercises.map((exercise) => (
              <ExerciseLogger
                key={exercise.id}
                session={data}
                groupId={group.id}
                exercise={exercise}
                busy={log.isPending}
                onLog={(payload) => log.mutate(payload)}
              />
            ))}
          </CardContent>
        </Card>
      ))}
      <SessionEditor
        sessionKey={sessionKey}
        session={data}
        onSaved={(next) =>
          cache.setQueryData(workoutKeys.session(sessionKey, id), next)
        }
      />
      <Button
        type="button"
        disabled={finalize.isPending}
        onClick={() => finalize.mutate()}
      >
        Finish workout
      </Button>
    </section>
  );
}

function ExerciseLogger({
  session,
  groupId,
  exercise,
  busy,
  onLog,
}: {
  session: WorkoutSession;
  groupId: string;
  exercise: WorkoutSession["groups"][number]["exercises"][number];
  busy: boolean;
  onLog: (input: {
    groupId: string;
    exerciseId: string;
    setKind: "warmup" | "working";
    reps?: number;
    holdSeconds?: number;
    load: number;
    loadUnit: "lb" | "kg";
    restSeconds: number;
  }) => void;
}) {
  const logs = session.logs.filter(
    (log) => log.exerciseId === exercise.exerciseId && !log.voidedAt,
  );
  const hold = exercise.effortKind === "hold";
  const [count, setCount] = useState(
    exercise.untilFailure
      ? ""
      : String(
          hold
            ? (exercise.plannedHoldSeconds ?? "")
            : (exercise.plannedReps ?? ""),
        ),
  );
  const [load, setLoad] = useState(
    exercise.plannedLoad === null ? "" : String(exercise.plannedLoad),
  );
  const restSeconds = exercise.restSeconds ?? session.defaultRestSeconds;
  const effort = hold
    ? { holdSeconds: Number(count) }
    : { reps: Number(count) };
  return (
    <div className="workout-exercise">
      <h3>{exercise.name}</h3>
      <p>
        Plan {exercise.plannedWarmupSets} warm-up · {exercise.plannedSets}×
        {formatPlan(exercise)}
        {exercise.plannedLoad === null
          ? " · enter load as you go"
          : ` @ ${exercise.plannedLoad} ${exercise.loadUnit}`}
      </p>
      <ul>
        {logs.map((log) => (
          <li key={log.id}>
            {log.setKind} · {formatLogged(log)} × {log.load} {log.loadUnit}
          </li>
        ))}
      </ul>
      <div className="workout-actions">
        <Input
          aria-label={`${exercise.name} ${hold ? "seconds" : "reps"}`}
          type="number"
          value={count}
          onChange={(event) => setCount(event.target.value)}
        />
        <Input
          aria-label={`${exercise.name} load`}
          type="number"
          value={load}
          onChange={(event) => setLoad(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy || load.trim() === "" || count.trim() === ""}
          onClick={() =>
            onLog({
              groupId,
              exerciseId: exercise.exerciseId,
              setKind: "warmup",
              ...effort,
              load: Number(load),
              loadUnit: exercise.loadUnit,
              restSeconds,
            })
          }
        >
          Log warm-up
        </Button>
        <Button
          type="button"
          disabled={busy || load.trim() === "" || count.trim() === ""}
          onClick={() =>
            onLog({
              groupId,
              exerciseId: exercise.exerciseId,
              setKind: "working",
              ...effort,
              load: Number(load),
              loadUnit: exercise.loadUnit,
              restSeconds,
            })
          }
        >
          Log working set
        </Button>
      </div>
    </div>
  );
}

function SessionEditor({
  sessionKey,
  session,
  onSaved,
}: {
  sessionKey: string;
  session: WorkoutSession;
  onSaved: (session: WorkoutSession) => void;
}) {
  const repo = repository(sessionKey);
  const [name, setName] = useState("");
  const library = useQuery({
    queryKey: workoutKeys.exercises(sessionKey, ""),
    queryFn: () => repo.listExercises({}),
  });
  const save = useMutation({
    mutationFn: () => {
      const found = (library.data?.items ?? []).find(
        (item) => item.name.toLowerCase() === name.trim().toLowerCase(),
      );
      const added =
        found?.effortKind === "hold"
          ? {
              name,
              plannedWarmupSets: 1,
              plannedSets: 3,
              plannedHoldSeconds: found.defaultHoldSeconds ?? 20,
              plannedLoad: 0,
              loadUnit: "lb" as const,
              effortKind: "hold" as const,
            }
          : {
              name,
              plannedWarmupSets: 1,
              plannedSets: 3,
              plannedReps: found?.defaultReps ?? 8,
              plannedLoad: 0,
              loadUnit: "lb" as const,
            };
      return repo.updateSession({
        id: session.id,
        groups: [
          ...session.groups.map((group) => ({
            kind: group.kind,
            exercises: group.exercises.map((exercise) => ({
              exerciseId: exercise.exerciseId,
              name: exercise.name,
              plannedWarmupSets: exercise.plannedWarmupSets,
              plannedSets: exercise.plannedSets,
              plannedReps: exercise.plannedReps,
              plannedHoldSeconds: exercise.plannedHoldSeconds,
              plannedLoad: exercise.plannedLoad ?? undefined,
              loadUnit: exercise.loadUnit,
              restSeconds: exercise.restSeconds,
              effortKind: exercise.effortKind,
              untilFailure: exercise.untilFailure,
            })),
          })),
          {
            kind: "straight" as const,
            exercises: [added],
          },
        ],
      });
    },
    onSuccess: onSaved,
  });
  return (
    <form
      className="workout-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) save.mutate();
      }}
    >
      <Field>
        <FieldLabel htmlFor="session-exercise">
          Add exercise to this session
        </FieldLabel>
        <Input
          id="session-exercise"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Button type="submit" variant="outline" disabled={save.isPending}>
        Add to session
      </Button>
    </form>
  );
}

function RecapView({ sessionKey, id }: { sessionKey: string; id: string }) {
  const repo = repository(sessionKey);
  const recap = useQuery({
    queryKey: workoutKeys.recap(sessionKey, id),
    queryFn: () => repo.getSessionRecap({ id }),
  });
  if (!recap.data) return <p>Loading recap…</p>;
  const { session, workingVolume, warmupSets, records } = recap.data;
  return (
    <section className="workout">
      <h1>{session.routineName} recap</h1>
      <p className="lede">
        {session.performedOn} · working volume {workingVolume} · {warmupSets}{" "}
        warm-up sets
      </p>
      {records.length > 0 && (
        <p>Records: {records.map((record) => record.kind).join(", ")}</p>
      )}
      {session.groups.map((group) => (
        <Card key={group.id}>
          <CardHeader>
            <CardTitle>
              {group.kind === "superset" ? "Superset" : "Straight set"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {group.exercises.map((exercise) => {
              const logs = session.logs.filter(
                (log) =>
                  log.exerciseId === exercise.exerciseId && !log.voidedAt,
              );
              return (
                <div key={exercise.id}>
                  <h3>{exercise.name}</h3>
                  <p>
                    Plan {exercise.plannedSets}×{formatPlan(exercise)}
                    {exercise.plannedLoad === null
                      ? ""
                      : ` @ ${exercise.plannedLoad} ${exercise.loadUnit}`}
                  </p>
                  <p>
                    Warm-up:{" "}
                    {logs
                      .filter((log) => log.setKind === "warmup")
                      .map(
                        (log) =>
                          `${formatLogged(log)}×${log.load} ${log.loadUnit}`,
                      )
                      .join(", ") || "none"}
                  </p>
                  <p>
                    Working:{" "}
                    {logs
                      .filter((log) => log.setKind === "working")
                      .map(
                        (log) =>
                          `${formatLogged(log)}×${log.load} ${log.loadUnit}`,
                      )
                      .join(", ") || "none"}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}
      <Link to="/workouts/history">Back to history</Link>
    </section>
  );
}

function WeekView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const recap = useQuery({
    queryKey: workoutKeys.week(sessionKey),
    queryFn: () => repo.getWeeklyRecap({}),
  });
  const [logging, setLogging] = useState(false);
  if (!recap.data) return <p>Loading week…</p>;
  const data = recap.data;
  return (
    <section className="workout">
      <h1>This week</h1>
      <p className="lede">
        {data.weekStart} to {data.weekEnd}. Frequency {data.frequency}. Program
        volume {data.programVolume}. Prior week frequency{" "}
        {data.priorWeek.frequency}.
      </p>
      <Button type="button" onClick={() => setLogging((value) => !value)}>
        Log activity
      </Button>
      {logging && (
        <ActivityLogForm
          sessionKey={sessionKey}
          onSaved={() => setLogging(false)}
        />
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>What</TableHead>
            <TableHead>Detail</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.sessions.map((session) => (
            <TableRow key={session.id}>
              <TableCell>{session.performedOn}</TableCell>
              <TableCell>{session.routineName}</TableCell>
              <TableCell>Volume {session.volume}</TableCell>
            </TableRow>
          ))}
          {data.activities.map((activity) => (
            <TableRow key={activity.id}>
              <TableCell>{activity.performedOn}</TableCell>
              <TableCell>{activity.name}</TableCell>
              <TableCell>
                {activity.durationSeconds
                  ? `${Math.round(activity.durationSeconds / 60)} min`
                  : "Logged"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

function ExercisesView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [effortKind, setEffortKind] = useState<EffortKind>("reps");
  const [defaultHoldSeconds, setDefaultHoldSeconds] = useState("20");
  const [preview, setPreview] = useState<Preview>();
  const exercises = useQuery({
    queryKey: workoutKeys.exercises(sessionKey, query),
    queryFn: () => repo.listExercises({ query: query || undefined }),
  });
  const stage = useMutation({
    mutationFn: () =>
      repo.saveExercise({
        name,
        effortKind,
        ...(effortKind === "hold"
          ? { defaultHoldSeconds: Number(defaultHoldSeconds) }
          : {}),
      }),
    onSuccess: setPreview,
  });
  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: async () => {
      setPreview(undefined);
      setName("");
      await cache.invalidateQueries({ queryKey: ["workout"] });
    },
  });
  return (
    <section className="workout">
      <h1>Exercise library</h1>
      <Input
        aria-label="Search exercises"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <form
        className="workout-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) stage.mutate();
        }}
      >
        <Input
          aria-label="New exercise name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Field>
          <FieldLabel htmlFor="exercise-effort">Effort</FieldLabel>
          <select
            id="exercise-effort"
            value={effortKind}
            onChange={(event) =>
              setEffortKind(event.target.value as EffortKind)
            }
          >
            <option value="reps">Reps</option>
            <option value="hold">Hold</option>
          </select>
        </Field>
        {effortKind === "hold" && (
          <Field>
            <FieldLabel htmlFor="exercise-hold">
              Default hold seconds
            </FieldLabel>
            <Input
              id="exercise-hold"
              type="number"
              min={1}
              max={3600}
              value={defaultHoldSeconds}
              onChange={(event) => setDefaultHoldSeconds(event.target.value)}
            />
          </Field>
        )}
        <Button type="submit">Save exercise</Button>
      </form>
      {preview && (
        <PreviewCard
          preview={preview}
          busy={decide.isPending}
          onConfirm={() => decide.mutate(true)}
          onCancel={() => decide.mutate(false)}
        />
      )}
      <ul>
        {(exercises.data?.items ?? []).map((exercise) => (
          <li key={exercise.id}>
            {exercise.name} · {exercise.effortKind}
            {exercise.effortKind === "hold" && exercise.defaultHoldSeconds
              ? ` · ${exercise.defaultHoldSeconds}s`
              : ""}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoutinesView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const routines = useQuery({
    queryKey: workoutKeys.routines(sessionKey),
    queryFn: () => repo.listRoutines({}),
  });
  const [preview, setPreview] = useState<Preview>();
  const [name, setName] = useState("Full body");
  const [exercise, setExercise] = useState("Squat");
  const [daysPerWeek, setDaysPerWeek] = useState("3");
  const [effortKind, setEffortKind] = useState<EffortKind>("reps");
  const [untilFailure, setUntilFailure] = useState(false);
  const [target, setTarget] = useState("8");
  const stage = useMutation({
    mutationFn: () =>
      repo.saveRoutine({
        name,
        daysPerWeek: Number(daysPerWeek),
        groups: [
          {
            kind: "straight",
            exercises: [
              {
                name: exercise,
                plannedWarmupSets: 1,
                plannedSets: 3,
                effortKind,
                untilFailure,
                ...(untilFailure
                  ? {}
                  : effortKind === "hold"
                    ? { plannedHoldSeconds: Number(target) }
                    : { plannedReps: Number(target) }),
              },
            ],
          },
        ],
      }),
    onSuccess: setPreview,
  });
  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: async () => {
      setPreview(undefined);
      await cache.invalidateQueries({ queryKey: ["workout"] });
    },
  });
  return (
    <section className="workout">
      <h1>Routines</h1>
      <form
        className="workout-form"
        onSubmit={(event) => {
          event.preventDefault();
          stage.mutate();
        }}
      >
        <Field>
          <FieldLabel htmlFor="routine-name">Name</FieldLabel>
          <Input
            id="routine-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="routine-exercise">First exercise</FieldLabel>
          <Input
            id="routine-exercise"
            value={exercise}
            onChange={(event) => setExercise(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="routine-frequency">Days per week</FieldLabel>
          <Input
            id="routine-frequency"
            type="number"
            min={1}
            max={7}
            value={daysPerWeek}
            onChange={(event) => setDaysPerWeek(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="routine-effort">Effort</FieldLabel>
          <select
            id="routine-effort"
            value={effortKind}
            onChange={(event) => {
              const next = event.target.value as EffortKind;
              setEffortKind(next);
              setTarget(next === "hold" ? "20" : "8");
            }}
          >
            <option value="reps">Reps</option>
            <option value="hold">Hold</option>
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="routine-failure">
            <input
              id="routine-failure"
              type="checkbox"
              checked={untilFailure}
              onChange={(event) => setUntilFailure(event.target.checked)}
            />{" "}
            Until failure
          </FieldLabel>
        </Field>
        {!untilFailure && (
          <Field>
            <FieldLabel htmlFor="routine-target">
              {effortKind === "hold" ? "Hold seconds" : "Reps"}
            </FieldLabel>
            <Input
              id="routine-target"
              type="number"
              min={1}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </Field>
        )}
        <Button type="submit">Save routine</Button>
      </form>
      {preview && (
        <PreviewCard
          preview={preview}
          busy={decide.isPending}
          onConfirm={() => decide.mutate(true)}
          onCancel={() => decide.mutate(false)}
        />
      )}
      {(routines.data?.items ?? []).map((routine) => (
        <Card key={routine.id}>
          <CardHeader>
            <CardTitle>{routine.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <p>{routine.daysPerWeek} days per week</p>
            {routine.groups.map((group) => (
              <p key={group.id}>
                {group.kind}:{" "}
                {group.exercises
                  .map((item) => `${item.name} ${formatPlan(item)}`)
                  .join(" + ")}
              </p>
            ))}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

function HistoryView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const history = useQuery({
    queryKey: workoutKeys.history(sessionKey),
    queryFn: () => repo.listWorkoutHistory({}),
  });
  return (
    <section className="workout">
      <h1>Workout history</h1>
      <ul>
        {(history.data?.items ?? []).map((event) => (
          <li key={event.id}>
            {event.at} · {event.summary}
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatPlan(
  exercise:
    | {
        untilFailure: boolean;
        effortKind: EffortKind;
        plannedReps: number | null;
        plannedHoldSeconds: number | null;
      }
    | undefined,
) {
  if (!exercise) return "";
  if (exercise.untilFailure) return "until failure";
  if (exercise.effortKind === "hold") {
    return `${exercise.plannedHoldSeconds ?? ""}s`;
  }
  return String(exercise.plannedReps ?? "");
}

function formatLogged(log: {
  reps: number | null;
  holdSeconds: number | null;
}) {
  if (log.holdSeconds != null) return `${log.holdSeconds}s`;
  return String(log.reps ?? "");
}
