import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { Textarea } from "@house/ui/components/textarea";
import type { TodoCategory } from "@house/contract";
import { repository } from "../../../model";
import { choresKeys } from "../model";
import { TODO_CATEGORIES } from "./add-dialog";

type Kind = "chore" | "todo";

export function ChoreFormView({
  sessionKey,
  kind,
  choreId,
  todoId,
}: {
  sessionKey: string;
  kind: Kind;
  choreId?: string;
  todoId?: string;
}) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const chore = useQuery({
    queryKey: choresKeys.chore(sessionKey, choreId ?? ""),
    queryFn: () => repo.getChore({ id: choreId! }),
    enabled: Boolean(choreId),
  });
  const todo = useQuery({
    queryKey: choresKeys.todo(sessionKey, todoId ?? ""),
    queryFn: () => repo.getTodo({ id: todoId! }),
    enabled: Boolean(todoId),
  });
  const existingChore = chore.data;
  const existingTodo = todo.data;
  const board = useQuery({
    queryKey: choresKeys.board(sessionKey),
    queryFn: () => repo.getChoreBoard({}),
  });
  const members = board.data?.members ?? [
    { seat: 1 as const, displayName: "Sean" },
    { seat: 2 as const, displayName: "Kelly" },
  ];
  const [taskKind, setTaskKind] = useState<Kind>(
    todoId || kind === "todo" ? "todo" : "chore",
  );
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [count, setCount] = useState(1);
  const [unit, setUnit] = useState<"days" | "weeks" | "months">("days");
  const [firstDueOn, setFirstDueOn] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [category, setCategory] = useState<TodoCategory>("errand");
  const [ownerSeat, setOwnerSeat] = useState<1 | 2 | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (existingChore) {
      setTaskKind("chore");
      setName(existingChore.name);
      setNotes(existingChore.notes);
      setCount(existingChore.interval.count);
      setUnit(existingChore.interval.unit);
      setFirstDueOn(existingChore.firstDueOn);
      setOwnerSeat(existingChore.ownerSeat);
    }
    if (existingTodo) {
      setTaskKind("todo");
      setName(existingTodo.title);
      setNotes(existingTodo.notes);
      setDueOn(existingTodo.dueOn ?? "");
      setCategory(existingTodo.category ?? "errand");
      setOwnerSeat(existingTodo.ownerSeat);
    }
  }, [existingChore, existingTodo]);

  const save = useMutation({
    mutationFn: async () => {
      if (taskKind === "chore") {
        return repo.saveChore({
          ...(choreId ? { id: choreId } : {}),
          ...(existingChore ? { revision: existingChore.revision } : {}),
          name: name.trim(),
          notes: notes.trim(),
          interval: { count, unit },
          firstDueOn,
          ownerSeat,
        });
      }
      return repo.saveTodo({
        ...(todoId ? { id: todoId } : {}),
        ...(existingTodo ? { revision: existingTodo.revision } : {}),
        title: name.trim(),
        notes: notes.trim(),
        dueOn: dueOn || null,
        category,
        ownerSeat,
      });
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["chores"] });
      await navigate({ to: taskKind === "todo" ? "/todos" : "/chores" });
    },
    onError: () => setError("Couldn’t save that change."),
  });

  const archive = useMutation({
    mutationFn: async () => {
      if (choreId) return repo.archiveChore({ id: choreId });
      return repo.archiveTodo({ id: todoId! });
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["chores"] });
      await navigate({ to: taskKind === "todo" ? "/todos" : "/chores" });
    },
    onError: () => setError("Couldn’t archive that."),
  });

  const canSave =
    name.trim().length > 0 &&
    (taskKind === "todo" || (firstDueOn.length === 10 && count >= 1));

  return (
    <section className="chores">
      <Link
        to={taskKind === "todo" ? "/todos" : "/chores"}
        className="chores-back"
      >
        <ChevronLeft />
        {taskKind === "todo" ? "Back to To-do list" : "Back to Chores"}
      </Link>
      <h1>{choreId || todoId ? "Edit" : "New chore"}</h1>
      <p className="lede">
        Set a recurring schedule or a one-off household task. Shared with the
        household. Either of you can pick it up or reassign it anytime.
      </p>
      {error ? <p role="alert">{error}</p> : null}
      <Card>
        <CardHeader>
          <CardTitle>Chore details</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="chore-name">Name</FieldLabel>
              <Input
                id="chore-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Water indoor plants"
              />
            </Field>
            {!choreId && !todoId && (
              <div className="kind-toggle">
                <Button
                  type="button"
                  variant={taskKind === "chore" ? "default" : "outline"}
                  onClick={() => setTaskKind("chore")}
                >
                  Recurring chore
                </Button>
                <Button
                  type="button"
                  variant={taskKind === "todo" ? "default" : "outline"}
                  onClick={() => setTaskKind("todo")}
                >
                  One-off to-do
                </Button>
              </div>
            )}
            {taskKind === "chore" ? (
              <div className="schedule-box">
                <Field>
                  <FieldLabel htmlFor="repeat-every">Repeat every</FieldLabel>
                  <div className="schedule-row">
                    <Input
                      id="repeat-every"
                      type="number"
                      min={1}
                      value={count}
                      onChange={(event) =>
                        setCount(Number(event.target.value) || 1)
                      }
                    />
                    <select
                      aria-label="Repeat unit"
                      value={unit}
                      onChange={(event) =>
                        setUnit(
                          event.target.value as "days" | "weeks" | "months",
                        )
                      }
                    >
                      <option value="days">days</option>
                      <option value="weeks">weeks</option>
                      <option value="months">months</option>
                    </select>
                  </div>
                </Field>
                <Field>
                  <FieldLabel htmlFor="first-due">First due date</FieldLabel>
                  <Input
                    id="first-due"
                    type="date"
                    value={firstDueOn}
                    onChange={(event) => setFirstDueOn(event.target.value)}
                  />
                </Field>
              </div>
            ) : (
              <>
                <Field>
                  <FieldLabel htmlFor="todo-due">
                    Due date (optional)
                  </FieldLabel>
                  <Input
                    id="todo-due"
                    type="date"
                    value={dueOn}
                    onChange={(event) => setDueOn(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="todo-category">Category</FieldLabel>
                  <select
                    id="todo-category"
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
              </>
            )}
            <div className="owner-choices">
              <span>Who owns it by default?</span>
              <div>
                <Button
                  type="button"
                  variant={ownerSeat === null ? "default" : "outline"}
                  onClick={() => setOwnerSeat(null)}
                >
                  Unassigned
                </Button>
                {members.map((member) => (
                  <OwnerChoice
                    key={member.seat}
                    seat={member.seat}
                    name={member.displayName}
                    selected={ownerSeat === member.seat}
                    onSelect={() => setOwnerSeat(member.seat)}
                  />
                ))}
              </div>
            </div>
            <Field>
              <FieldLabel htmlFor="chore-notes">Notes (optional)</FieldLabel>
              <Textarea
                id="chore-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
              />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="chore-form-footer">
          <span>
            {taskKind === "chore"
              ? "Shows on Today when due"
              : "Adds to Household To-do list"}
          </span>
          <div>
            {(choreId || todoId) && (
              <Button
                type="button"
                variant="outline"
                disabled={archive.isPending}
                onClick={() => archive.mutate()}
              >
                Archive
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              render={<Link to={taskKind === "todo" ? "/todos" : "/chores"} />}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!canSave || save.isPending}
              onClick={() => save.mutate()}
            >
              Save
            </Button>
          </div>
        </CardFooter>
      </Card>
    </section>
  );
}

function OwnerChoice({
  seat,
  name,
  selected,
  onSelect,
}: {
  seat: 1 | 2;
  name: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <Button
      type="button"
      variant={selected ? "default" : "outline"}
      onClick={onSelect}
    >
      <span className={`owner-dot seat${seat}`} aria-hidden="true" />
      {name}
    </Button>
  );
}
