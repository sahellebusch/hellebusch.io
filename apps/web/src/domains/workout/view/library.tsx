import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EffortKind, Preview } from "@house/contract";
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
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@house/ui/components/empty";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { rankExercises } from "./exercise-search";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@house/ui/components/toggle-group";
import { PreviewCard } from "../../health/view/preview";
import { repository } from "../../../model";
import { workoutKeys } from "../model";

export function LibraryView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [effortKind, setEffortKind] = useState<EffortKind>("reps");
  const [defaultHoldSeconds, setDefaultHoldSeconds] = useState("20");
  const [preview, setPreview] = useState<Preview>();
  const exercises = useQuery({
    queryKey: workoutKeys.exercises(sessionKey, ""),
    queryFn: () => repo.listExercises({}),
  });
  const visible = rankExercises(exercises.data?.items ?? [], query);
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
    <div className="workout-stack">
      <p className="lede">
        This catalog is shared. Anyone in the household can add or update an
        exercise.
      </p>
      <Input
        aria-label="Search exercises"
        placeholder="Search exercises"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {exercises.isPending ? (
        <p>Loading library…</p>
      ) : (exercises.data?.items ?? []).length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No exercises yet</EmptyTitle>
            <EmptyDescription>
              Add the first movement to the shared library.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : visible.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No matching exercises</EmptyTitle>
            <EmptyDescription>
              Try a shorter name, or add this movement below.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="workout-library-list">
          {visible.map((exercise) => (
            <Card key={exercise.id}>
              <CardHeader>
                <CardTitle>{exercise.name}</CardTitle>
                <CardDescription>
                  {exercise.effortKind === "hold"
                    ? `Hold${exercise.defaultHoldSeconds ? ` · ${exercise.defaultHoldSeconds}s` : ""}`
                    : "Reps"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Badge variant="secondary">
                  {exercise.effortKind === "hold" ? "Hold" : "Reps"}
                </Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Add exercise</CardTitle>
          <CardDescription>
            Saving the same name updates the shared exercise.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) stage.mutate();
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="exercise-name">Name</FieldLabel>
                <Input
                  id="exercise-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Effort</FieldLabel>
                <ToggleGroup
                  value={[effortKind]}
                  onValueChange={(value) =>
                    setEffortKind((value[0] ?? "reps") as EffortKind)
                  }
                >
                  <ToggleGroupItem value="reps">Reps</ToggleGroupItem>
                  <ToggleGroupItem value="hold">Hold</ToggleGroupItem>
                </ToggleGroup>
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
                    onChange={(event) =>
                      setDefaultHoldSeconds(event.target.value)
                    }
                  />
                </Field>
              )}
              <Button type="submit" disabled={stage.isPending}>
                Save exercise
              </Button>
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
