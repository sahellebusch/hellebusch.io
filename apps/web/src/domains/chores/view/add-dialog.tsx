import { useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";
import type { TodoCategory } from "@house/contract";
import { Button } from "@house/ui/components/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@house/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { Textarea } from "@house/ui/components/textarea";

export const TODO_CATEGORIES: { value: TodoCategory; label: string }[] = [
  { value: "errand", label: "Errand" },
  { value: "home", label: "Home" },
  { value: "kitchen", label: "Kitchen" },
  { value: "household", label: "Household" },
];

export function todoCategoryLabel(
  category: TodoCategory | null,
): string | null {
  return TODO_CATEGORIES.find((item) => item.value === category)?.label ?? null;
}

export type AddTodoInput = {
  title: string;
  notes: string;
  dueOn: string | null;
  category: TodoCategory;
  ownerSeat: 1 | 2 | null;
};

export function AddTodoDialog({
  open,
  members,
  busy,
  error,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  members: { seat: 1 | 2; displayName: string }[];
  busy: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onAdd: (input: AddTodoInput) => void;
}) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [category, setCategory] = useState<TodoCategory>("errand");
  const [ownerSeat, setOwnerSeat] = useState<1 | 2 | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setNotes("");
    setDueOn("");
    setCategory("errand");
    setOwnerSeat(null);
  }, [open]);

  const canSave = title.trim().length > 0 && !busy;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="todo-dialog">
        <DialogHeader className="todo-dialog-header">
          <span className="todo-dialog-icon" aria-hidden="true">
            <CircleCheck />
          </span>
          <DialogTitle>Add to-do</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSave) return;
            onAdd({
              title: title.trim(),
              notes: notes.trim(),
              dueOn: dueOn || null,
              category,
              ownerSeat,
            });
          }}
        >
          <DialogBody>
            {error ? <p role="alert">{error}</p> : null}
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="todo-task-name">Task name</FieldLabel>
                <Input
                  id="todo-task-name"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g. Pick up fresh cilantro & limes"
                  autoFocus
                />
              </Field>
              <div className="owner-choices">
                <span>Who owns it?</span>
                <div>
                  <Button
                    type="button"
                    variant={ownerSeat === null ? "default" : "outline"}
                    onClick={() => setOwnerSeat(null)}
                  >
                    Unassigned
                  </Button>
                  {members.map((member) => (
                    <Button
                      key={member.seat}
                      type="button"
                      variant={
                        ownerSeat === member.seat ? "default" : "outline"
                      }
                      onClick={() => setOwnerSeat(member.seat)}
                    >
                      <span
                        className={`owner-dot seat${member.seat}`}
                        aria-hidden="true"
                      />
                      {member.displayName}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="todo-dialog-split">
                <Field>
                  <FieldLabel htmlFor="todo-dialog-due">
                    Due date (optional)
                  </FieldLabel>
                  <Input
                    id="todo-dialog-due"
                    type="date"
                    value={dueOn}
                    onChange={(event) => setDueOn(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="todo-dialog-category">
                    Category
                  </FieldLabel>
                  <select
                    id="todo-dialog-category"
                    value={category}
                    onChange={(event) =>
                      setCategory(event.target.value as TodoCategory)
                    }
                  >
                    {TODO_CATEGORIES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="todo-dialog-notes">
                  Notes (optional)
                </FieldLabel>
                <Textarea
                  id="todo-dialog-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="e.g. Grab 2 bunches if they look fresh."
                  rows={3}
                />
              </Field>
            </FieldGroup>
          </DialogBody>
          <DialogFooter className="todo-dialog-footer">
            <span>Adds to Household To-do list</span>
            <div>
              <DialogClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DialogClose>
              <Button type="submit" disabled={!canSave}>
                Add to-do
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
