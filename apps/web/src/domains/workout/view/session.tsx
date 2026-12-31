import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Preview,
  WorkoutSession,
  WorkoutSuggestion,
} from "@house/contract";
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
import { Field, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { ExercisePicker } from "./exercise-picker";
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
import { celebrateRecord, RecordConfetti } from "./celebration";
import { formatDisplayDate, formatLogged, formatPlan } from "./format";

export function StartView({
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
          <Button type="button" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </>
      ) : pending ? (
        <p className="lede">Opening this routine…</p>
      ) : null}
      <Link to="/workouts">Back to overview</Link>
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

export function SuggestionView({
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
    onSuccess: () => void navigate({ to: "/workouts" }),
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
          <CardContent className="workout-stack">
            {group.exercises.map((exercise, exerciseIndex) => {
              const current =
                suggestion.data.current[groupIndex]?.exercises[exerciseIndex];
              return (
                <div key={exercise.exerciseId} className="workout-suggest-row">
                  <strong>{exercise.name}</strong>
                  <div className="workout-compare">
                    <p>
                      Current {current?.plannedWarmupSets ?? 0} warm-up ·{" "}
                      {current?.plannedSets}×{formatPlan(current)} @{" "}
                      {current?.plannedLoad ?? "not set"} {current?.loadUnit}
                    </p>
                    <p>
                      Suggested {exercise.plannedWarmupSets} warm-up ·{" "}
                      {exercise.plannedSets}×{formatPlan(exercise)}
                    </p>
                  </div>
                  <div className="workout-suggest-fields">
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
                  </div>
                  {exercise.rationale && (
                    <p className="lede">{exercise.rationale}</p>
                  )}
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

export function LiveSessionView({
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
  const [confetti, setConfetti] = useState(0);
  const [preview, setPreview] = useState<Preview>();
  const [restExerciseId, setRestExerciseId] = useState<string>();
  const [restLeft, setRestLeft] = useState<number | null>(null);
  const [restPaused, setRestPaused] = useState(false);
  const data = session.data;

  useEffect(() => {
    if (data?.status !== "done" || preview) return;
    void navigate({ to: `/workouts/session/${id}/recap` });
  }, [data?.status, id, navigate, preview]);

  useEffect(() => {
    if (restLeft === null || restPaused) return;
    if (restLeft <= 0) {
      setRestLeft(null);
      setRestExerciseId(undefined);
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
      setIndex: number;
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
        setIndex: input.setIndex,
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
        celebrateRecord(
          `${result.records[0].exerciseName ?? "Session"} volume ${result.records[0].value}`,
        );
        setConfetti((value) => value + 1);
      }
      setRestPaused(false);
      setRestExerciseId(input.exerciseId);
      setRestLeft(input.restSeconds);
    },
  });

  const update = useMutation({
    mutationFn: (input: {
      logId: string;
      reps?: number;
      holdSeconds?: number;
      load: number;
      loadUnit: "lb" | "kg";
    }) =>
      repo.updateSet({
        logId: input.logId,
        ...(input.reps != null ? { reps: input.reps } : {}),
        ...(input.holdSeconds != null
          ? { holdSeconds: input.holdSeconds }
          : {}),
        load: input.load,
        loadUnit: input.loadUnit,
      }),
    onSuccess: async (result) => {
      cache.setQueryData(workoutKeys.session(sessionKey, id), result.session);
      if (result.records[0]) {
        celebrateRecord(
          `${result.records[0].exerciseName ?? "Session"} volume ${result.records[0].value}`,
        );
        setConfetti((value) => value + 1);
      }
    },
  });

  const finalize = useMutation({
    mutationFn: () => repo.finalizeSession({ id }),
    onSuccess: async (result) => {
      if (result.preview) {
        setPreview(result.preview);
      }
      await cache.invalidateQueries({ queryKey: ["workout"] });
      if (result.records[0]) {
        celebrateRecord(`Session volume ${result.records[0].value}`);
        setConfetti((value) => value + 1);
      }
      if (result.preview) return;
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
  if (data.status === "done" && !preview) return <p>Opening recap…</p>;
  return (
    <section className="workout">
      <RecordConfetti burst={confetti} />
      <h1>{data.routineName}</h1>
      <p className="lede">
        {data.groups.reduce(
          (count, group) => count + group.exercises.length,
          0,
        )}{" "}
        exercises. Log and adjust each set as you go.
      </p>
      {preview && (
        <PreviewCard
          preview={preview}
          busy={decide.isPending}
          onConfirm={() => decide.mutate(true)}
          onCancel={() => decide.mutate(false)}
        />
      )}
      {data.groups.map((group) =>
        group.kind === "superset" ? (
          <Card key={group.id} className="workout-session-card">
            <CardHeader>
              <CardTitle>Superset</CardTitle>
              <CardDescription>
                Alternate these exercises, then rest.
              </CardDescription>
            </CardHeader>
            <CardContent className="workout-stack">
              {group.exercises.map((exercise) => (
                <ExerciseLogger
                  key={exercise.id}
                  session={data}
                  groupId={group.id}
                  exercise={exercise}
                  busy={log.isPending || update.isPending}
                  rest={
                    restLeft !== null && restExerciseId === exercise.exerciseId
                      ? {
                          seconds: restLeft,
                          paused: restPaused,
                          onTogglePause: () => setRestPaused((value) => !value),
                          onAdd: () =>
                            setRestLeft((value) => (value ?? 0) + 15),
                          onSkip: () => {
                            setRestLeft(null);
                            setRestExerciseId(undefined);
                          },
                        }
                      : undefined
                  }
                  onLog={(payload) => log.mutate(payload)}
                  onUpdate={(payload) => update.mutate(payload)}
                />
              ))}
            </CardContent>
          </Card>
        ) : (
          group.exercises.map((exercise) => (
            <ExerciseLogger
              key={exercise.id}
              session={data}
              groupId={group.id}
              exercise={exercise}
              busy={log.isPending || update.isPending}
              framed
              rest={
                restLeft !== null && restExerciseId === exercise.exerciseId
                  ? {
                      seconds: restLeft,
                      paused: restPaused,
                      onTogglePause: () => setRestPaused((value) => !value),
                      onAdd: () => setRestLeft((value) => (value ?? 0) + 15),
                      onSkip: () => {
                        setRestLeft(null);
                        setRestExerciseId(undefined);
                      },
                    }
                  : undefined
              }
              onLog={(payload) => log.mutate(payload)}
              onUpdate={(payload) => update.mutate(payload)}
            />
          ))
        ),
      )}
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

function plannedCount(
  exercise: WorkoutSession["groups"][number]["exercises"][number],
  hold: boolean,
) {
  if (exercise.untilFailure) return "";
  return String(
    hold ? (exercise.plannedHoldSeconds ?? "") : (exercise.plannedReps ?? ""),
  );
}

function plannedLoad(
  exercise: WorkoutSession["groups"][number]["exercises"][number],
) {
  return exercise.plannedLoad === null ? "0" : String(exercise.plannedLoad);
}

function ExerciseLogger({
  session,
  groupId,
  exercise,
  busy,
  framed = false,
  rest,
  onLog,
  onUpdate,
}: {
  session: WorkoutSession;
  groupId: string;
  exercise: WorkoutSession["groups"][number]["exercises"][number];
  busy: boolean;
  framed?: boolean;
  rest?: {
    seconds: number;
    paused: boolean;
    onTogglePause: () => void;
    onAdd: () => void;
    onSkip: () => void;
  };
  onLog: (input: {
    groupId: string;
    exerciseId: string;
    setKind: "warmup" | "working";
    setIndex: number;
    reps?: number;
    holdSeconds?: number;
    load: number;
    loadUnit: "lb" | "kg";
    restSeconds: number;
  }) => void;
  onUpdate: (input: {
    logId: string;
    reps?: number;
    holdSeconds?: number;
    load: number;
    loadUnit: "lb" | "kg";
  }) => void;
}) {
  const logs = session.logs.filter(
    (log) => log.exerciseId === exercise.exerciseId && !log.voidedAt,
  );
  const hold = exercise.effortKind === "hold";
  const [extraWorking, setExtraWorking] = useState(0);
  const restSeconds = exercise.restSeconds ?? session.defaultRestSeconds;
  const workingLogged = logs.filter((log) => log.setKind === "working").length;
  const warmupLogs = logs.filter((log) => log.setKind === "warmup");
  const workingLogs = logs.filter((log) => log.setKind === "working");
  const warmupCount = Math.max(
    exercise.plannedWarmupSets,
    ...warmupLogs.map((log) => log.setIndex + 1),
    0,
  );
  const workingCount = Math.max(
    exercise.plannedSets + extraWorking,
    ...workingLogs.map((log) => log.setIndex + 1),
    0,
  );
  const warmupRows = Array.from({ length: warmupCount }, (_, setIndex) => ({
    id: `${exercise.id}:warmup:${setIndex}`,
    setIndex,
    log: warmupLogs.find((log) => log.setIndex === setIndex),
  }));
  const workingRows = Array.from({ length: workingCount }, (_, setIndex) => ({
    id: `${exercise.id}:working:${setIndex}`,
    setIndex,
    log: workingLogs.find((log) => log.setIndex === setIndex),
  }));
  const plan = `${exercise.plannedWarmupSets} warm-up · ${exercise.plannedSets}×${formatPlan(exercise)}${
    exercise.plannedLoad === null
      ? ""
      : ` @ ${exercise.plannedLoad} ${exercise.loadUnit}`
  }`;
  const body = (
    <>
      <div className="workout-set-list">
        <div className="workout-set-head">
          <span>{hold ? "Seconds" : "Reps"}</span>
          <span>Load ({exercise.loadUnit})</span>
          <span className="sr-only">Action</span>
        </div>
        {warmupRows.map((row) => (
          <SetRow
            key={row.id}
            exercise={exercise}
            groupId={groupId}
            hold={hold}
            busy={busy}
            restSeconds={restSeconds}
            setKind="warmup"
            setIndex={row.setIndex}
            log={row.log}
            onLog={onLog}
            onUpdate={onUpdate}
          />
        ))}
        {workingRows.map((row) => (
          <SetRow
            key={row.id}
            exercise={exercise}
            groupId={groupId}
            hold={hold}
            busy={busy}
            restSeconds={restSeconds}
            setKind="working"
            setIndex={row.setIndex}
            log={row.log}
            onLog={onLog}
            onUpdate={onUpdate}
          />
        ))}
      </div>
      <div className="workout-log-buttons">
        <Button
          type="button"
          variant="outline"
          onClick={() => setExtraWorking((value) => value + 1)}
        >
          Add set
        </Button>
      </div>
      {rest && (
        <div className="workout-rest" role="timer">
          <strong>Rest {rest.seconds}s</strong>
          <Button type="button" variant="outline" onClick={rest.onTogglePause}>
            {rest.paused ? "Resume" : "Pause"}
          </Button>
          <Button type="button" variant="outline" onClick={rest.onAdd}>
            +15s
          </Button>
          <Button type="button" variant="ghost" onClick={rest.onSkip}>
            Skip
          </Button>
        </div>
      )}
    </>
  );

  if (!framed) {
    return (
      <div className="workout-exercise">
        <div className="workout-exercise-head">
          <h3>{exercise.name}</h3>
          <Badge variant="secondary">
            {workingLogged}/{exercise.plannedSets}
          </Badge>
        </div>
        <p className="lede">{plan}</p>
        {body}
      </div>
    );
  }

  return (
    <Card className="workout-session-card">
      <CardHeader>
        <CardTitle>{exercise.name}</CardTitle>
        <CardDescription>{plan}</CardDescription>
        <CardAction>
          <Badge variant="secondary">
            {workingLogged}/{exercise.plannedSets}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="workout-exercise">{body}</CardContent>
    </Card>
  );
}

function SetRow({
  exercise,
  groupId,
  hold,
  busy,
  restSeconds,
  setKind,
  setIndex,
  log,
  onLog,
  onUpdate,
}: {
  exercise: WorkoutSession["groups"][number]["exercises"][number];
  groupId: string;
  hold: boolean;
  busy: boolean;
  restSeconds: number;
  setKind: "warmup" | "working";
  setIndex: number;
  log?: WorkoutSession["logs"][number];
  onLog: (input: {
    groupId: string;
    exerciseId: string;
    setKind: "warmup" | "working";
    setIndex: number;
    reps?: number;
    holdSeconds?: number;
    load: number;
    loadUnit: "lb" | "kg";
    restSeconds: number;
  }) => void;
  onUpdate: (input: {
    logId: string;
    reps?: number;
    holdSeconds?: number;
    load: number;
    loadUnit: "lb" | "kg";
  }) => void;
}) {
  const [count, setCount] = useState(
    log
      ? String(hold ? (log.holdSeconds ?? "") : (log.reps ?? ""))
      : plannedCount(exercise, hold),
  );
  const [load, setLoad] = useState(
    log ? String(log.load) : plannedLoad(exercise),
  );
  useEffect(() => {
    if (!log) return;
    setCount(String(hold ? (log.holdSeconds ?? "") : (log.reps ?? "")));
    setLoad(String(log.load));
  }, [hold, log]);
  const effort = hold
    ? { holdSeconds: Number(count) }
    : { reps: Number(count) };
  const dirty =
    log != null &&
    (count !== String(hold ? (log.holdSeconds ?? "") : (log.reps ?? "")) ||
      load !== String(log.load));
  const label =
    setKind === "warmup" ? `Warm-up ${setIndex + 1}` : `Set ${setIndex + 1}`;
  return (
    <div className="workout-set-row" data-kind={setKind}>
      <Field>
        <Input
          aria-label={`${exercise.name} ${label} ${hold ? "seconds" : "reps"}`}
          type="number"
          value={count}
          onChange={(event) => setCount(event.target.value)}
        />
      </Field>
      <Field>
        <Input
          aria-label={`${exercise.name} ${label} load`}
          type="number"
          value={load}
          onChange={(event) => setLoad(event.target.value)}
        />
      </Field>
      {log && !dirty ? (
        <Badge variant="secondary" className="workout-set-action">
          Logged
        </Badge>
      ) : log ? (
        <Button
          type="button"
          className="workout-set-action"
          disabled={busy || count.trim() === ""}
          onClick={() =>
            onUpdate({
              logId: log.id,
              ...effort,
              load: Number(load || 0),
              loadUnit: exercise.loadUnit,
            })
          }
        >
          Save
        </Button>
      ) : (
        <Button
          type="button"
          className="workout-set-action"
          variant={setKind === "working" ? "default" : "outline"}
          disabled={busy || count.trim() === ""}
          onClick={() =>
            onLog({
              groupId,
              exerciseId: exercise.exerciseId,
              setKind,
              setIndex,
              ...effort,
              load: Number(load || 0),
              loadUnit: exercise.loadUnit,
              restSeconds,
            })
          }
        >
          Log
        </Button>
      )}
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
    onSuccess: (saved) => {
      setName("");
      onSaved(saved);
    },
  });
  return (
    <Card className="workout-session-card">
      <CardHeader>
        <CardTitle>Add exercise</CardTitle>
        <CardDescription>
          Search the shared library or type a new name.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="workout-add-exercise"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) save.mutate();
          }}
        >
          <Field>
            <FieldLabel htmlFor="session-exercise-name">Exercise</FieldLabel>
            <ExercisePicker
              id="session-exercise-name"
              items={library.data?.items ?? []}
              value={name}
              onValueChange={setName}
              disabled={library.isPending}
            />
          </Field>
          <Button type="submit" variant="outline" disabled={save.isPending}>
            Add to session
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function RecapExercise({
  session,
  exercise,
  hideName = false,
}: {
  session: WorkoutSession;
  exercise: WorkoutSession["groups"][number]["exercises"][number];
  hideName?: boolean;
}) {
  const logs = session.logs.filter(
    (log) => log.exerciseId === exercise.exerciseId && !log.voidedAt,
  );
  return (
    <div className="workout-exercise">
      {!hideName && <h3>{exercise.name}</h3>}
      {!hideName && (
        <p className="lede">
          Plan {exercise.plannedSets}×{formatPlan(exercise)}
          {exercise.plannedLoad === null
            ? ""
            : ` @ ${exercise.plannedLoad} ${exercise.loadUnit}`}
        </p>
      )}
      {logs.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Set</TableHead>
              <TableHead>Effort</TableHead>
              <TableHead>Load</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {logs.map((log) => (
              <TableRow key={log.id}>
                <TableCell>{log.setKind}</TableCell>
                <TableCell>{formatLogged(log)}</TableCell>
                <TableCell>
                  {log.load} {log.loadUnit}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="lede">No sets logged.</p>
      )}
    </div>
  );
}

export function RecapView({
  sessionKey,
  id,
}: {
  sessionKey: string;
  id: string;
}) {
  const repo = repository(sessionKey);
  const recap = useQuery({
    queryKey: workoutKeys.recap(sessionKey, id),
    queryFn: () => repo.getSessionRecap({ id }),
  });
  if (!recap.data) return <p>Loading recap…</p>;
  const { session, workingVolume, warmupSets, records } = recap.data;
  return (
    <section className="workout">
      <h1>{session.routineName}</h1>
      <p className="lede">
        {formatDisplayDate(session.performedOn)} · working volume{" "}
        {workingVolume} · {warmupSets} warm-up sets
      </p>
      {records.length > 0 && (
        <p>Records: {records.map((record) => record.kind).join(", ")}</p>
      )}
      {session.groups.map((group) =>
        group.kind === "superset" ? (
          <Card key={group.id} className="workout-session-card">
            <CardHeader>
              <CardTitle>Superset</CardTitle>
            </CardHeader>
            <CardContent className="workout-stack">
              {group.exercises.map((exercise) => (
                <RecapExercise
                  key={exercise.id}
                  session={session}
                  exercise={exercise}
                />
              ))}
            </CardContent>
          </Card>
        ) : (
          group.exercises.map((exercise) => (
            <Card key={exercise.id} className="workout-session-card">
              <CardHeader>
                <CardTitle>{exercise.name}</CardTitle>
                <CardDescription>
                  Plan {exercise.plannedSets}×{formatPlan(exercise)}
                  {exercise.plannedLoad === null
                    ? ""
                    : ` @ ${exercise.plannedLoad} ${exercise.loadUnit}`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RecapExercise session={session} exercise={exercise} hideName />
              </CardContent>
            </Card>
          ))
        ),
      )}
      <Link to="/workouts">Back to overview</Link>
    </section>
  );
}
