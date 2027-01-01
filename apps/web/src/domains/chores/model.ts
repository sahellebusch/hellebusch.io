export const choresKeys = {
  board: (sessionKey: string) => ["chores", "board", sessionKey] as const,
  today: (sessionKey: string) => ["chores", "today", sessionKey] as const,
  chore: (sessionKey: string, id: string) =>
    ["chores", "chore", sessionKey, id] as const,
  todos: (sessionKey: string) => ["chores", "todos", sessionKey] as const,
  todo: (sessionKey: string, id: string) =>
    ["chores", "todo", sessionKey, id] as const,
};

export type OwnerFilter = "all" | "1" | "2" | "open";

export function matchesOwner(
  ownerSeat: 1 | 2 | null,
  filter: OwnerFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "open") return ownerSeat === null;
  return ownerSeat === Number(filter);
}
