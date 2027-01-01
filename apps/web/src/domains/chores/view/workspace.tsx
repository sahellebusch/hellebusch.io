import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { repository } from "../../../model";
import { choresKeys, type OwnerFilter } from "../model";
import type { AddTodoInput } from "./add-dialog";
import { ChoresBoard } from "./board";
import { ChoreFormView } from "./form";
import { TodoBoard } from "./todos";

export function ChoresWorkspace({ sessionKey }: { sessionKey: string }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (path === "/chores/new") {
    return <ChoreFormView sessionKey={sessionKey} kind="chore" />;
  }
  if (path.startsWith("/chores/") && path.endsWith("/edit")) {
    return (
      <ChoreFormView
        sessionKey={sessionKey}
        kind="chore"
        choreId={path.split("/")[2]}
      />
    );
  }
  if (path.startsWith("/todos/") && path.endsWith("/edit")) {
    return (
      <ChoreFormView
        sessionKey={sessionKey}
        kind="todo"
        todoId={path.split("/")[2]}
      />
    );
  }
  if (path === "/todos" || path.startsWith("/todos/")) {
    return <TodosWorkspace sessionKey={sessionKey} />;
  }
  return <BoardWorkspace sessionKey={sessionKey} />;
}

function useMySeat(
  sessionKey: string,
  members?: { seat: 1 | 2; displayName: string }[],
) {
  const settings = useQuery({
    queryKey: ["settings", sessionKey],
    queryFn: () => repository(sessionKey).getSettings({}),
  });
  const match = members?.find(
    (member) => member.displayName === settings.data?.preferences.displayName,
  );
  return match?.seat ?? 1;
}

function BoardWorkspace({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const board = useQuery({
    queryKey: choresKeys.board(sessionKey),
    queryFn: () => repo.getChoreBoard({}),
  });
  const mySeat = useMySeat(sessionKey, board.data?.members);
  const refresh = () => cache.invalidateQueries({ queryKey: ["chores"] });
  const complete = useMutation({
    mutationFn: (id: string) => repo.completeChore({ id }),
    onSuccess: refresh,
  });
  const undo = useMutation({
    mutationFn: (id: string) => repo.undoCompleteChore({ id }),
    onSuccess: refresh,
  });
  const assignChore = useMutation({
    mutationFn: (input: { id: string; ownerSeat: 1 | 2 | null }) =>
      repo.assignChore(input),
    onSuccess: refresh,
  });
  const assignTodo = useMutation({
    mutationFn: (input: { id: string; ownerSeat: 1 | 2 | null }) =>
      repo.assignTodo(input),
    onSuccess: refresh,
  });
  const [addOpen, setAddOpen] = useState(false);
  const [addError, setAddError] = useState("");
  const addTodo = useMutation({
    mutationFn: (input: AddTodoInput) => repo.saveTodo(input),
    onSuccess: async () => {
      setAddError("");
      setAddOpen(false);
      await refresh();
    },
    onError: () => setAddError("Couldn’t add that to-do."),
  });
  const completeTodo = useMutation({
    mutationFn: (id: string) => repo.completeTodo({ id }),
    onSuccess: refresh,
  });

  if (!board.data) {
    return <p>{board.isError ? "Couldn’t load chores." : "Loading chores…"}</p>;
  }
  return (
    <ChoresBoard
      board={board.data}
      mySeat={mySeat}
      onComplete={(chore) => complete.mutate(chore.id)}
      onUndo={(chore) => undo.mutate(chore.id)}
      onAssignChore={(id, ownerSeat) => assignChore.mutate({ id, ownerSeat })}
      onAssignTodo={(id, ownerSeat) => assignTodo.mutate({ id, ownerSeat })}
      onAddTodo={(input) => addTodo.mutate(input)}
      onToggleTodo={(todo) => completeTodo.mutate(todo.id)}
      addOpen={addOpen}
      addBusy={addTodo.isPending}
      addError={addError}
      onAddOpenChange={(open) => {
        setAddOpen(open);
        if (!open) setAddError("");
      }}
    />
  );
}

function TodosWorkspace({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const list = useQuery({
    queryKey: choresKeys.todos(sessionKey),
    queryFn: () => repo.listTodos({}),
  });
  const mySeat = useMySeat(sessionKey, list.data?.members);
  const [filter, setFilter] = useState<OwnerFilter>("all");
  const refresh = () => cache.invalidateQueries({ queryKey: ["chores"] });
  const [addOpen, setAddOpen] = useState(false);
  const [addError, setAddError] = useState("");
  const addTodo = useMutation({
    mutationFn: (input: AddTodoInput) => repo.saveTodo(input),
    onSuccess: async () => {
      setAddError("");
      setAddOpen(false);
      await refresh();
    },
    onError: () => setAddError("Couldn’t add that to-do."),
  });
  const completeTodo = useMutation({
    mutationFn: (id: string) => repo.completeTodo({ id }),
    onSuccess: refresh,
  });
  const undoTodo = useMutation({
    mutationFn: (id: string) => repo.undoTodo({ id }),
    onSuccess: refresh,
  });
  const assignTodo = useMutation({
    mutationFn: (input: { id: string; ownerSeat: 1 | 2 | null }) =>
      repo.assignTodo(input),
    onSuccess: refresh,
  });

  if (!list.data) {
    return <p>{list.isError ? "Couldn’t load to-dos." : "Loading to-dos…"}</p>;
  }
  return (
    <TodoBoard
      list={list.data}
      mySeat={mySeat}
      filter={filter}
      onFilter={setFilter}
      addOpen={addOpen}
      addBusy={addTodo.isPending}
      addError={addError}
      onAddOpenChange={(open) => {
        setAddOpen(open);
        if (!open) setAddError("");
      }}
      onAdd={(input) => addTodo.mutate(input)}
      onToggle={(todo) => completeTodo.mutate(todo.id)}
      onUndo={(todo) => undoTodo.mutate(todo.id)}
      onAssign={(id, ownerSeat) => assignTodo.mutate({ id, ownerSeat })}
    />
  );
}
