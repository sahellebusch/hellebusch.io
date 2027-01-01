import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import type { ChoreBoard, Todo, TodoList } from "@house/contract";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { matchesOwner, type OwnerFilter } from "../model";
import {
  AddTodoDialog,
  todoCategoryLabel,
  type AddTodoInput,
} from "./add-dialog";
import { OwnerFilterBar, OwnerMenu } from "./owner";

function todoMeta(todo: Todo): string {
  const category = todoCategoryLabel(todo.category);
  const detail = todo.dueOn
    ? `Due ${todo.dueOn}`
    : `Added by ${todo.createdByName}`;
  return category ? `${category} · ${detail}` : detail;
}

export function TodoPanel({
  board,
  mySeat,
  addOpen,
  addBusy,
  addError,
  onAddOpenChange,
  onAdd,
  onToggle,
  onAssign,
}: {
  board: ChoreBoard;
  mySeat: 1 | 2;
  addOpen: boolean;
  addBusy: boolean;
  addError: string;
  onAddOpenChange: (open: boolean) => void;
  onAdd: (input: AddTodoInput) => void;
  onToggle: (todo: Todo) => void;
  onAssign: (id: string, ownerSeat: 1 | 2 | null) => void;
}) {
  return (
    <Card className="todo-panel">
      <CardHeader>
        <CardTitle>To-do list</CardTitle>
        <span>{board.todoOpenCount} open</span>
      </CardHeader>
      <CardContent>
        <Button
          type="button"
          variant="outline"
          className="todo-add-button"
          onClick={() => onAddOpenChange(true)}
        >
          <Plus />
          Add to-do
        </Button>
        <ul className="todo-compact-list">
          {board.todos.map((todo) => (
            <li key={todo.id}>
              <label>
                <input
                  type="checkbox"
                  checked={false}
                  onChange={() => onToggle(todo)}
                />
                <span>{todo.title}</span>
              </label>
              <OwnerMenu
                members={board.members}
                ownerSeat={todo.ownerSeat}
                ownerName={todo.ownerName}
                mySeat={mySeat}
                onAssign={(ownerSeat) => onAssign(todo.id, ownerSeat)}
              />
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter>
        <span>{board.todoCompletedTodayCount} completed today</span>
        <Link to="/todos">Show done</Link>
      </CardFooter>
      <AddTodoDialog
        open={addOpen}
        members={board.members}
        busy={addBusy}
        error={addError}
        onOpenChange={onAddOpenChange}
        onAdd={onAdd}
      />
    </Card>
  );
}

export function TodoBoard({
  list,
  mySeat,
  filter,
  addOpen,
  addBusy,
  addError,
  onFilter,
  onAddOpenChange,
  onAdd,
  onToggle,
  onUndo,
  onAssign,
}: {
  list: TodoList;
  mySeat: 1 | 2;
  filter: OwnerFilter;
  addOpen: boolean;
  addBusy: boolean;
  addError: string;
  onFilter: (filter: OwnerFilter) => void;
  onAddOpenChange: (open: boolean) => void;
  onAdd: (input: AddTodoInput) => void;
  onToggle: (todo: Todo) => void;
  onUndo: (todo: Todo) => void;
  onAssign: (id: string, ownerSeat: 1 | 2 | null) => void;
}) {
  const open = list.open.filter((todo) => matchesOwner(todo.ownerSeat, filter));
  return (
    <section className="chores todos">
      <div className="chores-hero">
        <div>
          <h1>To-do list</h1>
          <p className="lede">
            One-off errands, home projects, and reminders. Shared with the
            household. Grab any open task or reassign it anytime.
          </p>
        </div>
        <div className="todo-hero-actions">
          <span>
            {list.openCount} open · {list.completedTodayCount} completed today
          </span>
          <Button type="button" onClick={() => onAddOpenChange(true)}>
            <Plus />
            Add to-do
          </Button>
        </div>
      </div>
      <OwnerFilterBar
        members={list.members}
        value={filter}
        onChange={onFilter}
      />
      <div className="todo-open-list">
        {open.map((todo) => (
          <article key={todo.id} className="todo-row">
            <label>
              <input
                type="checkbox"
                checked={false}
                onChange={() => onToggle(todo)}
              />
              <span>
                <strong>{todo.title}</strong>
                <small>{todoMeta(todo)}</small>
              </span>
            </label>
            <div className="todo-row-actions">
              <OwnerMenu
                members={list.members}
                ownerSeat={todo.ownerSeat}
                ownerName={todo.ownerName}
                mySeat={mySeat}
                onAssign={(next) => onAssign(todo.id, next)}
              />
              <Link to="/todos/$todoId/edit" params={{ todoId: todo.id }}>
                Edit
              </Link>
            </div>
          </article>
        ))}
      </div>
      <section className="todo-done">
        <h2>Completed today</h2>
        {list.completedToday.length === 0 ? (
          <p className="lede">Nothing completed yet today.</p>
        ) : (
          <ul>
            {list.completedToday.map((todo) => (
              <li key={todo.id}>
                <span>{todo.title}</span>
                <span>
                  {todo.completedByName}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onUndo(todo)}
                  >
                    Undo
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <AddTodoDialog
        open={addOpen}
        members={list.members}
        busy={addBusy}
        error={addError}
        onOpenChange={onAddOpenChange}
        onAdd={onAdd}
      />
    </section>
  );
}
