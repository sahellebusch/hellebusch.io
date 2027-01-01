import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ListChecks, Plus } from "lucide-react";
import type { Chore, ChoreBoard, Todo } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@house/ui/components/empty";
import { matchesOwner, type OwnerFilter } from "../model";
import { OwnerFilterBar, OwnerMenu } from "./owner";
import { TodoPanel } from "./todos";
import type { AddTodoInput } from "./add-dialog";

export function ChoresBoard({
  board,
  mySeat,
  onComplete,
  onUndo,
  onAssignChore,
  onAssignTodo,
  onAddTodo,
  onToggleTodo,
  addOpen,
  addBusy,
  addError,
  onAddOpenChange,
}: {
  board: ChoreBoard;
  mySeat: 1 | 2;
  onComplete: (chore: Chore) => void;
  onUndo: (chore: Chore) => void;
  onAssignChore: (id: string, ownerSeat: 1 | 2 | null) => void;
  onAssignTodo: (id: string, ownerSeat: 1 | 2 | null) => void;
  onAddTodo: (input: AddTodoInput) => void;
  onToggleTodo: (todo: Todo) => void;
  addOpen: boolean;
  addBusy: boolean;
  addError: string;
  onAddOpenChange: (open: boolean) => void;
}) {
  const [filter, setFilter] = useState<OwnerFilter>("all");
  const [done, setDone] = useState<Chore>();
  const overdue = withUndoRow(
    board.overdue.filter((chore) => matchesOwner(chore.ownerSeat, filter)),
    done,
    "overdue",
  );
  const dueToday = withUndoRow(
    board.dueToday.filter((chore) => matchesOwner(chore.ownerSeat, filter)),
    done,
    "due",
  );
  const upcoming = board.upcoming.filter(
    (chore) => matchesOwner(chore.ownerSeat, filter) && chore.id !== done?.id,
  );

  return (
    <section className="chores">
      <div className="chores-hero">
        <div>
          <h1>Chores</h1>
          <p className="lede">
            Recurring household chores and general to-dos. Shared with the
            household. Pick up any open task or reassign anytime.
          </p>
        </div>
        <Button render={<Link to="/chores/new" />}>
          <Plus />
          Add chore
        </Button>
      </div>
      <div className="chores-toolbar">
        <OwnerFilterBar
          members={board.members}
          value={filter}
          onChange={setFilter}
        />
        <div className="chores-counts">
          <span className="overdue">{board.overdueCount} overdue</span>
          <span>{board.dueTodayCount} due today</span>
        </div>
      </div>
      <div className="chores-layout">
        <div className="chores-main">
          <ChoreSection
            title="Overdue"
            count={overdue.length}
            hint="Sorted by longest overdue"
            empty="No overdue chores."
            chores={overdue}
            board={board}
            mySeat={mySeat}
            doneId={done?.id}
            onComplete={(chore) => {
              setDone(chore);
              onComplete(chore);
            }}
            onUndo={(chore) => {
              setDone(undefined);
              onUndo(chore);
            }}
            onAssign={onAssignChore}
          />
          <ChoreSection
            title="Due today"
            count={dueToday.length}
            hint={board.date}
            empty="Nothing due today."
            chores={dueToday}
            board={board}
            mySeat={mySeat}
            doneId={done?.id}
            onComplete={(chore) => {
              setDone(chore);
              onComplete(chore);
            }}
            onUndo={(chore) => {
              setDone(undefined);
              onUndo(chore);
            }}
            onAssign={onAssignChore}
          />
          <section className="chores-section">
            <div className="chores-section-head">
              <h2>Upcoming</h2>
              <span>Next 7 days</span>
            </div>
            {upcoming.length === 0 ? (
              <p className="lede">No upcoming chores in the next 7 days.</p>
            ) : (
              <div className="upcoming-list">
                {upcoming.map((chore) => (
                  <div key={chore.id} className="upcoming-row">
                    <div>
                      <strong>{chore.name}</strong>
                      <small>
                        {chore.scheduleLabel} · Due {chore.nextDueOn}
                      </small>
                    </div>
                    <div className="chore-actions">
                      <OwnerMenu
                        members={board.members}
                        ownerSeat={chore.ownerSeat}
                        ownerName={chore.ownerName}
                        mySeat={mySeat}
                        onAssign={(ownerSeat) =>
                          onAssignChore(chore.id, ownerSeat)
                        }
                      />
                      <Link
                        to="/chores/$choreId/edit"
                        params={{ choreId: chore.id }}
                      >
                        Edit
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        <TodoPanel
          board={board}
          mySeat={mySeat}
          addOpen={addOpen}
          addBusy={addBusy}
          addError={addError}
          onAddOpenChange={onAddOpenChange}
          onAdd={onAddTodo}
          onToggle={onToggleTodo}
          onAssign={onAssignTodo}
        />
      </div>
    </section>
  );
}

function ChoreSection({
  title,
  count,
  hint,
  empty,
  chores,
  board,
  mySeat,
  doneId,
  onComplete,
  onUndo,
  onAssign,
}: {
  title: string;
  count: number;
  hint: string;
  empty: string;
  chores: Chore[];
  board: ChoreBoard;
  mySeat: 1 | 2;
  doneId?: string;
  onComplete: (chore: Chore) => void;
  onUndo: (chore: Chore) => void;
  onAssign: (id: string, ownerSeat: 1 | 2 | null) => void;
}) {
  return (
    <section className="chores-section">
      <div className="chores-section-head">
        <h2>
          {title} <Badge variant="secondary">{count}</Badge>
        </h2>
        <span>{hint}</span>
      </div>
      {chores.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{empty}</EmptyTitle>
            <EmptyDescription>
              Add a recurring chore to start tracking it here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        chores.map((chore) => (
          <article key={chore.id} className="chore-row">
            <div className="chore-copy">
              <span className="chore-icon">
                <ListChecks />
              </span>
              <div>
                <h3>
                  {chore.name}
                  {chore.bucket === "overdue" && (
                    <Badge variant="destructive">
                      {chore.overdueDays}{" "}
                      {chore.overdueDays === 1 ? "day" : "days"} overdue
                    </Badge>
                  )}
                </h3>
                <p>{chore.lastDoneLabel}</p>
              </div>
            </div>
            <div className="chore-actions">
              <OwnerMenu
                members={board.members}
                ownerSeat={chore.ownerSeat}
                ownerName={chore.ownerName}
                mySeat={mySeat}
                onAssign={(ownerSeat) => onAssign(chore.id, ownerSeat)}
              />
              {doneId === chore.id ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onUndo(chore)}
                >
                  Undo
                </Button>
              ) : (
                <Button
                  type="button"
                  variant={chore.bucket === "overdue" ? "default" : "outline"}
                  onClick={() => onComplete(chore)}
                >
                  <Check />
                  Done
                </Button>
              )}
              <Link to="/chores/$choreId/edit" params={{ choreId: chore.id }}>
                Edit
              </Link>
            </div>
          </article>
        ))
      )}
    </section>
  );
}

function withUndoRow(
  chores: Chore[],
  done: Chore | undefined,
  bucket: Chore["bucket"],
): Chore[] {
  if (!done || done.bucket !== bucket) return chores;
  if (chores.some((chore) => chore.id === done.id)) return chores;
  return [done, ...chores];
}
