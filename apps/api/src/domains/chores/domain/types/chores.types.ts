import { z } from "zod";

export const domainEntityId = z.ulid();

export type ChoreIntervalUnit = "days" | "weeks" | "months";

export type ChoreIntervalRecord = {
  readonly count: number;
  readonly unit: ChoreIntervalUnit;
};

export type OwnerSeat = 1 | 2 | null;

export type TodoCategory = "errand" | "home" | "kitchen" | "household";

export type ChoreBucket = "overdue" | "due" | "upcoming" | "later";

export type ChoreRecord = {
  readonly id: string;
  readonly name: string;
  readonly notes: string;
  readonly interval: ChoreIntervalRecord;
  readonly firstDueOn: string;
  readonly nextDueOn: string;
  readonly ownerSeat: OwnerSeat;
  readonly createdBySeat: 1 | 2;
  readonly archivedAt: string | null;
  readonly revision: number;
};

export type ChoreCompletionRecord = {
  readonly id: string;
  readonly choreId: string;
  readonly completedOn: string;
  readonly completedBySeat: 1 | 2;
  readonly previousNextDueOn: string;
  readonly completedAt: string;
};

export type TodoRecord = {
  readonly id: string;
  readonly title: string;
  readonly notes: string;
  readonly dueOn: string | null;
  readonly category: TodoCategory | null;
  readonly ownerSeat: OwnerSeat;
  readonly createdBySeat: 1 | 2;
  readonly completedAt: string | null;
  readonly completedBySeat: 1 | 2 | null;
  readonly archivedAt: string | null;
  readonly revision: number;
};

export type HouseholdMemberName = {
  readonly seat: 1 | 2;
  readonly displayName: string;
};
