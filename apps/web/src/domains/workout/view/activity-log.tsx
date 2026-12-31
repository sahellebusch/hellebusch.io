import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@house/ui/components/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@house/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { repository } from "../../../model";
import { workoutKeys } from "../model";

export function ActivityLogDialog({
  sessionKey,
  open,
  onOpenChange,
}: {
  sessionKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Log activity</DialogTitle>
          <DialogDescription>
            Record a walk, ride, or other one-off session.
          </DialogDescription>
        </DialogHeader>
        <ActivityLogForm
          sessionKey={sessionKey}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export function ActivityLogForm({
  sessionKey,
  onSaved,
}: {
  sessionKey: string;
  onSaved?: () => void;
}) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const names = useQuery({
    queryKey: workoutKeys.activities(sessionKey),
    queryFn: () => repo.listActivityNames({}),
  });
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState("30");
  const [distance, setDistance] = useState("");
  const [rounds, setRounds] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () =>
      repo.logActivity({
        name,
        durationSeconds: Math.max(1, Number(minutes) * 60),
        ...(distance || rounds
          ? {
              metrics: {
                ...(distance ? { distance: Number(distance) } : {}),
                ...(rounds ? { rounds: Number(rounds) } : {}),
              },
            }
          : {}),
        ...(note.trim() ? { note } : {}),
      }),
    onSuccess: async () => {
      setError("");
      await cache.invalidateQueries({ queryKey: ["workout"] });
      onSaved?.();
    },
    onError: () => setError("Couldn’t save that activity."),
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) {
          setError("Name the activity.");
          return;
        }
        save.mutate();
      }}
    >
      <DialogBody>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="activity-name">Activity</FieldLabel>
            <Input
              id="activity-name"
              list="activity-names"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <datalist id="activity-names">
              {(names.data?.names ?? []).map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </Field>
          <Field>
            <FieldLabel htmlFor="activity-minutes">
              Duration (minutes)
            </FieldLabel>
            <Input
              id="activity-minutes"
              type="number"
              min={1}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="activity-distance">
              Distance (optional)
            </FieldLabel>
            <Input
              id="activity-distance"
              type="number"
              min={0}
              value={distance}
              onChange={(event) => setDistance(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="activity-rounds">Rounds (optional)</FieldLabel>
            <Input
              id="activity-rounds"
              type="number"
              min={1}
              value={rounds}
              onChange={(event) => setRounds(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="activity-note">Note (optional)</FieldLabel>
            <Input
              id="activity-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          {error && <p role="alert">{error}</p>}
        </FieldGroup>
      </DialogBody>
      <DialogFooter>
        <Button type="submit" disabled={save.isPending}>
          Save activity
        </Button>
      </DialogFooter>
    </form>
  );
}
