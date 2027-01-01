import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EffortKind, Preview, WorkoutRoutine } from "@house/contract";
import { ArrowLeft, NotebookPen, Plus } from "lucide-react";
import { Button } from "@house/ui/components/button";
import { Field, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@house/ui/components/toggle-group";
import { PreviewCard } from "../../health/view/preview";
import { repository } from "../../../model";
import { workoutKeys } from "../model";
import { ExercisePicker } from "./exercise-picker";
import { formatPlan } from "./format";

type DraftExercise = {
  id: string;
  exerciseId?: string;
  name: string;
  plannedWarmupSets: number;
  plannedSets: string;
  target: string;
  effortKind: EffortKind;
  untilFailure: boolean;
  plannedLoad?: number | null;
  loadUnit?: WorkoutRoutine["groups"][number]["exercises"][number]["loadUnit"];
  restSeconds?: number | null;
};

type DraftGroup = {
  id: string;
  kind: WorkoutRoutine["groups"][number]["kind"];
  exercises: DraftExercise[];
};

const emptyExercise = (): DraftExercise => ({
  id: crypto.randomUUID(),
  name: "",
  plannedWarmupSets: 1,
  plannedSets: "3",
  target: "8",
  effortKind: "reps",
  untilFailure: false,
});

function draftFromRoutine(routine: WorkoutRoutine): DraftGroup[] {
  return routine.groups.map((group) => ({
    id: group.id,
    kind: group.kind,
    exercises: group.exercises.map((exercise) => ({
      id: exercise.id,
      exerciseId: exercise.exerciseId,
      name: exercise.name,
      plannedWarmupSets: exercise.plannedWarmupSets,
      plannedSets: String(exercise.plannedSets),
      target:
        exercise.effortKind === "hold"
          ? String(exercise.plannedHoldSeconds ?? 20)
          : String(exercise.plannedReps ?? 8),
      effortKind: exercise.effortKind,
      untilFailure: exercise.untilFailure,
      plannedLoad: exercise.plannedLoad,
      loadUnit: exercise.loadUnit,
      restSeconds: exercise.restSeconds,
    })),
  }));
}

function exerciseReady(exercise: DraftExercise) {
  if (!exercise.name.trim()) return false;
  if (!Number(exercise.plannedSets)) return false;
  if (exercise.untilFailure) return true;
  return Boolean(Number(exercise.target));
}

function countLabel(count: number) {
  if (count === 0) return "0 exercises added yet";
  return `${count} ${count === 1 ? "exercise" : "exercises"} added`;
}

export function RoutineBuilderView({
  sessionKey,
  routineId,
}: {
  sessionKey: string;
  routineId?: string;
}) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const editing = Boolean(routineId);
  const routines = useQuery({
    queryKey: workoutKeys.routines(sessionKey),
    queryFn: () => repo.listRoutines({}),
  });
  const library = useQuery({
    queryKey: workoutKeys.exercises(sessionKey, ""),
    queryFn: () => repo.listExercises({}),
  });
  const routine = (routines.data?.items ?? []).find(
    (item) => item.id === routineId,
  );
  const [name, setName] = useState("");
  const [daysPerWeek, setDaysPerWeek] = useState("3");
  const [groups, setGroups] = useState<DraftGroup[]>([]);
  const [draft, setDraft] = useState<DraftExercise>(emptyExercise);
  const [preview, setPreview] = useState<Preview>();
  const [loadedId, setLoadedId] = useState<string>();

  useEffect(() => {
    if (!routine || loadedId === routine.id) return;
    setName(routine.name);
    setDaysPerWeek(String(routine.daysPerWeek));
    setGroups(draftFromRoutine(routine));
    setDraft(emptyExercise());
    setLoadedId(routine.id);
  }, [routine, loadedId]);

  const added = groups.flatMap((group) => group.exercises);
  const pendingGroups = exerciseReady(draft)
    ? [
        ...groups,
        {
          id: draft.id,
          kind: "straight" as const,
          exercises: [draft],
        },
      ]
    : groups;

  const stage = useMutation({
    mutationFn: () =>
      repo.saveRoutine({
        name: name.trim(),
        daysPerWeek: Number(daysPerWeek),
        groups: pendingGroups.map((group) => ({
          kind: group.kind,
          exercises: group.exercises.map((exercise) => ({
            ...(exercise.exerciseId ? { exerciseId: exercise.exerciseId } : {}),
            name: exercise.name.trim(),
            plannedWarmupSets: exercise.plannedWarmupSets,
            plannedSets: Number(exercise.plannedSets),
            effortKind: exercise.effortKind,
            untilFailure: exercise.untilFailure,
            ...(exercise.plannedLoad != null
              ? { plannedLoad: exercise.plannedLoad }
              : {}),
            ...(exercise.loadUnit ? { loadUnit: exercise.loadUnit } : {}),
            ...(exercise.restSeconds !== undefined
              ? { restSeconds: exercise.restSeconds }
              : {}),
            ...(exercise.untilFailure
              ? {}
              : exercise.effortKind === "hold"
                ? { plannedHoldSeconds: Number(exercise.target) }
                : { plannedReps: Number(exercise.target) }),
          })),
        })),
      }),
    onSuccess: setPreview,
  });

  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: async (result) => {
      setPreview(undefined);
      if (result.committed) {
        await cache.invalidateQueries({ queryKey: ["workout"] });
        void navigate({ to: "/workouts/routines" });
      }
    },
  });

  function addDraft() {
    if (!exerciseReady(draft)) return;
    setGroups((current) => [
      ...current,
      { id: draft.id, kind: "straight", exercises: [draft] },
    ]);
    setDraft(emptyExercise());
  }

  function removeExercise(exerciseId: string) {
    setGroups((current) =>
      current
        .map((group) => ({
          ...group,
          exercises: group.exercises.filter(
            (exercise) => exercise.id !== exerciseId,
          ),
        }))
        .filter((group) => group.exercises.length > 0)
        .map((group) =>
          group.exercises.length === 1
            ? { ...group, kind: "straight" as const }
            : group,
        ),
    );
  }

  function editExercise(exercise: DraftExercise) {
    setDraft(exercise);
    removeExercise(exercise.id);
  }

  if (editing && routines.isPending) return <p>Loading routine…</p>;
  if (editing && !routines.isPending && !routine) {
    return (
      <section className="workout routine-builder">
        <Link to="/workouts/routines" className="kitchen-back">
          <ArrowLeft />
          Back to Routines
        </Link>
        <p role="alert">That routine was not found.</p>
      </section>
    );
  }

  const canSave =
    Boolean(name.trim()) &&
    Number(daysPerWeek) >= 1 &&
    pendingGroups.some((group) =>
      group.exercises.some((exercise) => exerciseReady(exercise)),
    );

  return (
    <section className="workout routine-builder">
      <div className="routine-builder-intro">
        <Link to="/workouts/routines" className="kitchen-back">
          <ArrowLeft />
          Back to Routines
        </Link>
        <div>
          <h1>{editing ? "Edit routine" : "New routine"}</h1>
          <p className="lede">
            Add one or more exercises from the shared household library. Saving
            still asks you to confirm.
          </p>
        </div>
      </div>
      <article className="routine-builder-card">
        <header className="routine-builder-head">
          <div className="routine-builder-title">
            <span className="routine-builder-icon">
              <NotebookPen />
            </span>
            <h2>Routine details</h2>
          </div>
          <span>Personal plan</span>
        </header>
        <form
          className="routine-builder-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) stage.mutate();
          }}
        >
          <div className="routine-builder-meta">
            <Field>
              <FieldLabel htmlFor="routine-name">Name</FieldLabel>
              <Input
                id="routine-name"
                placeholder="e.g. Upper Body B"
                value={name}
                onChange={(event) => setName(event.target.value)}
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
          </div>
          {added.length > 0 ? (
            <ul className="routine-builder-added">
              {groups.map((group) => (
                <li key={group.id}>
                  {group.kind === "superset" ? (
                    <p className="routine-builder-superset">Superset</p>
                  ) : null}
                  {group.exercises.map((exercise) => (
                    <div
                      key={exercise.id}
                      className="routine-builder-added-row"
                    >
                      <div>
                        <strong>{exercise.name}</strong>
                        <span>
                          {exercise.plannedSets} ×{" "}
                          {formatPlan({
                            untilFailure: exercise.untilFailure,
                            effortKind: exercise.effortKind,
                            plannedReps: Number(exercise.target) || null,
                            plannedHoldSeconds: Number(exercise.target) || null,
                          })}
                        </span>
                      </div>
                      <div className="workout-actions">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => editExercise(exercise)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => removeExercise(exercise.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="routine-builder-add">
            <div className="routine-builder-add-head">
              <span>Add an exercise</span>
              <span className="routine-builder-badge">Shared library</span>
            </div>
            <Field>
              <FieldLabel htmlFor="routine-exercise">Exercise</FieldLabel>
              <ExercisePicker
                id="routine-exercise"
                items={library.data?.items ?? []}
                value={draft.name}
                disabled={library.isPending}
                onValueChange={(next, found) =>
                  setDraft((current) => ({
                    ...current,
                    name: next,
                    ...(found
                      ? {
                          exerciseId: found.id,
                          effortKind: found.effortKind,
                          target:
                            found.effortKind === "hold"
                              ? String(found.defaultHoldSeconds ?? 20)
                              : String(found.defaultReps ?? 8),
                        }
                      : { exerciseId: undefined }),
                  }))
                }
              />
            </Field>
            <div className="routine-builder-effort">
              <Field>
                <FieldLabel>Effort</FieldLabel>
                <ToggleGroup
                  value={[draft.effortKind]}
                  onValueChange={(value) => {
                    const next = (value[0] ?? "reps") as EffortKind;
                    setDraft((current) => ({
                      ...current,
                      effortKind: next,
                      target: next === "hold" ? "20" : "8",
                    }));
                  }}
                >
                  <ToggleGroupItem value="reps">Reps</ToggleGroupItem>
                  <ToggleGroupItem value="hold">Hold</ToggleGroupItem>
                </ToggleGroup>
              </Field>
              <label className="routine-builder-failure">
                <input
                  type="checkbox"
                  checked={draft.untilFailure}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      untilFailure: event.target.checked,
                    }))
                  }
                />
                Until failure
              </label>
            </div>
            <div className="routine-builder-sets">
              <Field>
                <FieldLabel htmlFor="routine-sets">Working sets</FieldLabel>
                <Input
                  id="routine-sets"
                  type="number"
                  min={1}
                  value={draft.plannedSets}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      plannedSets: event.target.value,
                    }))
                  }
                />
              </Field>
              {!draft.untilFailure ? (
                <Field>
                  <FieldLabel htmlFor="routine-target">
                    {draft.effortKind === "hold" ? "Hold seconds" : "Reps"}
                  </FieldLabel>
                  <Input
                    id="routine-target"
                    type="number"
                    min={1}
                    value={draft.target}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        target: event.target.value,
                      }))
                    }
                  />
                </Field>
              ) : null}
            </div>
            <div className="routine-builder-add-action">
              <Button
                type="button"
                variant="outline"
                disabled={!exerciseReady(draft)}
                onClick={addDraft}
              >
                <Plus data-icon="inline-start" />
                Add exercise
              </Button>
            </div>
          </div>
        </form>
        <footer className="routine-builder-foot">
          <span>
            {countLabel(
              pendingGroups.flatMap((group) => group.exercises).length,
            )}
          </span>
          <div className="workout-actions">
            <Button
              type="button"
              variant="outline"
              render={<Link to="/workouts/routines" />}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!canSave || stage.isPending}
              onClick={() => stage.mutate()}
            >
              Save routine
            </Button>
          </div>
        </footer>
      </article>
      {preview ? (
        <PreviewCard
          preview={preview}
          busy={decide.isPending}
          onConfirm={() => decide.mutate(true)}
          onCancel={() => decide.mutate(false)}
        />
      ) : null}
    </section>
  );
}
