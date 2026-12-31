import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EffortKind, Preview } from "@house/contract";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@house/ui/components/empty";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { ExercisePicker } from "./exercise-picker";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@house/ui/components/toggle-group";
import { PreviewCard } from "../../health/view/preview";
import { repository } from "../../../model";
import { workoutKeys } from "../model";
import { formatPlan } from "./format";

type DraftExercise = {
  id: string;
  name: string;
  plannedSets: string;
  target: string;
  effortKind: EffortKind;
  untilFailure: boolean;
};

const emptyExercise = (): DraftExercise => ({
  id: crypto.randomUUID(),
  name: "",
  plannedSets: "3",
  target: "8",
  effortKind: "reps",
  untilFailure: false,
});

export function RoutinesView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const routines = useQuery({
    queryKey: workoutKeys.routines(sessionKey),
    queryFn: () => repo.listRoutines({}),
  });
  const today = useQuery({
    queryKey: workoutKeys.today(sessionKey),
    queryFn: () => repo.getWorkoutToday({}),
  });
  const canStart = today.data != null && today.data.sessions.length === 0;
  const library = useQuery({
    queryKey: workoutKeys.exercises(sessionKey, ""),
    queryFn: () => repo.listExercises({}),
  });
  const [preview, setPreview] = useState<Preview>();
  const [name, setName] = useState("");
  const [daysPerWeek, setDaysPerWeek] = useState("3");
  const [exercises, setExercises] = useState<DraftExercise[]>([
    emptyExercise(),
  ]);
  const stage = useMutation({
    mutationFn: () =>
      repo.saveRoutine({
        name,
        daysPerWeek: Number(daysPerWeek),
        groups: exercises
          .filter((exercise) => exercise.name.trim())
          .map((exercise) => ({
            kind: "straight" as const,
            exercises: [
              {
                name: exercise.name.trim(),
                plannedWarmupSets: 1,
                plannedSets: Number(exercise.plannedSets),
                effortKind: exercise.effortKind,
                untilFailure: exercise.untilFailure,
                ...(exercise.untilFailure
                  ? {}
                  : exercise.effortKind === "hold"
                    ? { plannedHoldSeconds: Number(exercise.target) }
                    : { plannedReps: Number(exercise.target) }),
              },
            ],
          })),
      }),
    onSuccess: setPreview,
  });
  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: async () => {
      setPreview(undefined);
      setName("");
      setExercises([emptyExercise()]);
      await cache.invalidateQueries({ queryKey: ["workout"] });
    },
  });

  return (
    <div className="workout-stack">
      <p className="lede">
        Your plans stay personal. Exercises come from the shared household
        library.
      </p>
      {routines.isPending ? (
        <p>Loading routines…</p>
      ) : (routines.data?.items ?? []).length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No routines yet</EmptyTitle>
            <EmptyDescription>
              Save a plan below, then start it from Overview.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        (routines.data?.items ?? []).map((routine) => (
          <Card key={routine.id}>
            <CardHeader>
              <CardTitle>{routine.name}</CardTitle>
              <CardDescription>
                {routine.daysPerWeek} days per week
              </CardDescription>
            </CardHeader>
            <CardContent className="workout-routine-groups">
              {routine.groups.map((group) => (
                <p key={group.id}>
                  {group.exercises
                    .map(
                      (item) =>
                        `${item.name} · ${item.plannedSets}×${formatPlan(item)}`,
                    )
                    .join(" + ")}
                </p>
              ))}
            </CardContent>
            {canStart && (
              <CardFooter>
                <Button
                  type="button"
                  onClick={() =>
                    void navigate({ to: `/workouts/start/${routine.id}` })
                  }
                >
                  Start
                </Button>
              </CardFooter>
            )}
          </Card>
        ))
      )}
      <Card>
        <CardHeader>
          <CardTitle>New routine</CardTitle>
          <CardDescription>
            Add one or more exercises. Saving still asks you to confirm.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim() && exercises.some((item) => item.name.trim())) {
                stage.mutate();
              }
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="routine-name">Name</FieldLabel>
                <Input
                  id="routine-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="routine-frequency">
                  Days per week
                </FieldLabel>
                <Input
                  id="routine-frequency"
                  type="number"
                  min={1}
                  max={7}
                  value={daysPerWeek}
                  onChange={(event) => setDaysPerWeek(event.target.value)}
                />
              </Field>
              {exercises.map((exercise, index) => (
                <div key={exercise.id} className="workout-draft-exercise">
                  <Field>
                    <FieldLabel htmlFor={`routine-exercise-${index}`}>
                      Exercise
                    </FieldLabel>
                    <ExercisePicker
                      id={`routine-exercise-${index}`}
                      items={library.data?.items ?? []}
                      value={exercise.name}
                      disabled={library.isPending}
                      onValueChange={(next, found) =>
                        setExercises((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? {
                                  ...item,
                                  name: next,
                                  ...(found
                                    ? {
                                        effortKind: found.effortKind,
                                        target:
                                          found.effortKind === "hold"
                                            ? String(
                                                found.defaultHoldSeconds ?? 20,
                                              )
                                            : String(found.defaultReps ?? 8),
                                      }
                                    : {}),
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Effort</FieldLabel>
                    <ToggleGroup
                      value={[exercise.effortKind]}
                      onValueChange={(value) => {
                        const next = (value[0] ?? "reps") as EffortKind;
                        setExercises((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? {
                                  ...item,
                                  effortKind: next,
                                  target: next === "hold" ? "20" : "8",
                                }
                              : item,
                          ),
                        );
                      }}
                    >
                      <ToggleGroupItem value="reps">Reps</ToggleGroupItem>
                      <ToggleGroupItem value="hold">Hold</ToggleGroupItem>
                    </ToggleGroup>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`routine-sets-${index}`}>
                      Working sets
                    </FieldLabel>
                    <Input
                      id={`routine-sets-${index}`}
                      type="number"
                      min={1}
                      value={exercise.plannedSets}
                      onChange={(event) =>
                        setExercises((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, plannedSets: event.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </Field>
                  {!exercise.untilFailure && (
                    <Field>
                      <FieldLabel htmlFor={`routine-target-${index}`}>
                        {exercise.effortKind === "hold"
                          ? "Hold seconds"
                          : "Reps"}
                      </FieldLabel>
                      <Input
                        id={`routine-target-${index}`}
                        type="number"
                        min={1}
                        value={exercise.target}
                        onChange={(event) =>
                          setExercises((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, target: event.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </Field>
                  )}
                  <Field>
                    <FieldLabel htmlFor={`routine-failure-${index}`}>
                      <input
                        id={`routine-failure-${index}`}
                        type="checkbox"
                        checked={exercise.untilFailure}
                        onChange={(event) =>
                          setExercises((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...item,
                                    untilFailure: event.target.checked,
                                  }
                                : item,
                            ),
                          )
                        }
                      />{" "}
                      Until failure
                    </FieldLabel>
                  </Field>
                </div>
              ))}
              <div className="workout-actions">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setExercises((current) => [...current, emptyExercise()])
                  }
                >
                  Add exercise
                </Button>
                <Button type="submit" disabled={stage.isPending}>
                  Save routine
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      {preview && (
        <PreviewCard
          preview={preview}
          busy={decide.isPending}
          onConfirm={() => decide.mutate(true)}
          onCancel={() => decide.mutate(false)}
        />
      )}
    </div>
  );
}
