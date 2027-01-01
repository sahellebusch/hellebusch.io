import type { Chore, Todo } from "@house/contract";
import type { ChoreEntity } from "../../domain/entities/chore.entity";
import type { ChoreCompletionEntity } from "../../domain/entities/chore-completion.entity";
import type { TodoEntity } from "../../domain/entities/todo.entity";
import type { ChoreScheduleDomainService } from "../../domain/services/chore-schedule.service";
import type {
  HouseholdMemberName,
  OwnerSeat,
} from "../../domain/types/chores.types";

export function memberName(
  members: readonly HouseholdMemberName[],
  seat: OwnerSeat | 1 | 2,
): string | null {
  if (seat !== 1 && seat !== 2) return null;
  return members.find((member) => member.seat === seat)?.displayName ?? null;
}

export function toChoreContract(
  entity: ChoreEntity,
  members: readonly HouseholdMemberName[],
  schedule: ChoreScheduleDomainService,
  today: string,
  lastCompletion: ChoreCompletionEntity | null,
): Chore {
  const snapshot = entity.snapshot();
  const lastCompletedByName = lastCompletion
    ? memberName(members, lastCompletion.completedBySeat)
    : null;
  const scheduleLabel = schedule.scheduleLabel(snapshot.interval);
  return {
    id: snapshot.id,
    name: snapshot.name,
    notes: snapshot.notes,
    interval: snapshot.interval,
    firstDueOn: snapshot.firstDueOn,
    nextDueOn: snapshot.nextDueOn,
    ownerSeat: snapshot.ownerSeat,
    ownerName: memberName(members, snapshot.ownerSeat),
    createdBySeat: snapshot.createdBySeat,
    createdByName: memberName(members, snapshot.createdBySeat) ?? "Household",
    lastCompletedOn: lastCompletion?.completedOn ?? null,
    lastCompletedByName,
    scheduleLabel,
    lastDoneLabel: lastCompletion
      ? `${scheduleLabel} · Last done ${schedule.shortDate(lastCompletion.completedOn)} by ${lastCompletedByName}`
      : scheduleLabel,
    bucket: schedule.bucket(snapshot.nextDueOn, today),
    overdueDays: schedule.overdueDays(snapshot.nextDueOn, today),
    revision: snapshot.revision,
  };
}

export function toTodoContract(
  entity: TodoEntity,
  members: readonly HouseholdMemberName[],
): Todo {
  const snapshot = entity.snapshot();
  return {
    id: snapshot.id,
    title: snapshot.title,
    notes: snapshot.notes,
    dueOn: snapshot.dueOn,
    category: snapshot.category,
    ownerSeat: snapshot.ownerSeat,
    ownerName: memberName(members, snapshot.ownerSeat),
    createdBySeat: snapshot.createdBySeat,
    createdByName: memberName(members, snapshot.createdBySeat) ?? "Household",
    completedAt: snapshot.completedAt,
    completedBySeat: snapshot.completedBySeat,
    completedByName: memberName(members, snapshot.completedBySeat),
    revision: snapshot.revision,
  };
}
