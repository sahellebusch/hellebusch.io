import { Inject, Injectable } from "@nestjs/common";
import type {
  Chore,
  ChoreBoard,
  ChoresToday,
  SaveChoreInput,
  SaveTodoInput,
  Todo,
  TodoList,
} from "@house/contract";
import { DateTime } from "luxon";
import { createUlid } from "../../../../shared/ddd/ulid";
import type { Session } from "../../../identity/domain/entities/session.entity";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "../../../settings/application/cqrs/queries/get-member-settings.query";
import { ChoreEntity } from "../../domain/entities/chore.entity";
import { ChoreCompletionEntity } from "../../domain/entities/chore-completion.entity";
import { TodoEntity } from "../../domain/entities/todo.entity";
import {
  ChoreNotFoundError,
  ChoresRuleViolationError,
  TodoNotFoundError,
} from "../../domain/errors/chores.error";
import { ChoreCompletionRepositoryPort } from "../../domain/ports/chore-completion-repository.port";
import { ChoreRepositoryPort } from "../../domain/ports/chore-repository.port";
import { ChoreUnitOfWorkPort } from "../../domain/ports/chore-unit-of-work.port";
import { TodoRepositoryPort } from "../../domain/ports/todo-repository.port";
import { ChoreScheduleDomainService } from "../../domain/services/chore-schedule.service";
import type {
  HouseholdMemberName,
  OwnerSeat,
} from "../../domain/types/chores.types";
import { OwnerSeatValueObject } from "../../domain/value-objects/owner-seat.value-object";
import { toChoreContract, toTodoContract } from "../mappers/chores.mapper";

type StagedChorePayload =
  | {
      readonly action: "saveChore";
      readonly chore: SaveChoreInput & {
        id: string;
        createdBySeat: 1 | 2;
        nextDueOn: string;
      };
    }
  | {
      readonly action: "archiveChore";
      readonly id: string;
      readonly archivedAt: string;
    }
  | {
      readonly action: "saveTodo";
      readonly todo: SaveTodoInput & {
        id: string;
        createdBySeat: 1 | 2;
      };
    }
  | {
      readonly action: "archiveTodo";
      readonly id: string;
      readonly archivedAt: string;
    };

@Injectable()
export class ChoresService {
  constructor(
    @Inject(ChoreRepositoryPort)
    private readonly chores: ChoreRepositoryPort,
    @Inject(ChoreCompletionRepositoryPort)
    private readonly completions: ChoreCompletionRepositoryPort,
    @Inject(TodoRepositoryPort)
    private readonly todos: TodoRepositoryPort,
    @Inject(ChoreUnitOfWorkPort)
    private readonly unitOfWork: ChoreUnitOfWorkPort,
    @Inject(ChoreScheduleDomainService)
    private readonly schedule: ChoreScheduleDomainService,
    @Inject(GetMemberSettingsQueryHandler)
    private readonly settings: GetMemberSettingsQueryHandler,
  ) {}

  async getBoard(session: Session): Promise<ChoreBoard> {
    const context = await this.context(session.seat);
    const chores = await this.activeChores(context);
    const todos = await this.activeTodos(context);
    const overdue = chores
      .filter((chore) => chore.bucket === "overdue")
      .sort((a, b) => b.overdueDays - a.overdueDays);
    const dueToday = chores.filter((chore) => chore.bucket === "due");
    const upcoming = chores.filter((chore) => chore.bucket === "upcoming");
    const openTodos = todos.filter((todo) => !todo.completedAt);
    const completedToday = todos.filter((todo) =>
      this.completedOn(todo.completedAt, context.timeZone, context.date),
    );
    return {
      date: context.date,
      members: [...context.members],
      overdue,
      dueToday,
      upcoming,
      todos: openTodos,
      overdueCount: overdue.length,
      dueTodayCount: dueToday.length,
      todoOpenCount: openTodos.length,
      todoCompletedTodayCount: completedToday.length,
    };
  }

  async getToday(session: Session): Promise<ChoresToday> {
    const board = await this.getBoard(session);
    return {
      date: board.date,
      members: board.members,
      overdueCount: board.overdueCount,
      dueTodayCount: board.dueTodayCount,
      items: [...board.overdue, ...board.dueToday].slice(0, 3),
    };
  }

  async getChore(session: Session, id: string): Promise<Chore> {
    const context = await this.context(session.seat);
    const entity = await this.requireChore(id);
    if (entity.archivedAt) throw new ChoreNotFoundError();
    return this.mapChore(entity, context);
  }

  async listTodos(session: Session): Promise<TodoList> {
    const context = await this.context(session.seat);
    const todos = await this.activeTodos(context);
    const open = todos.filter((todo) => !todo.completedAt);
    const completedToday = todos.filter((todo) =>
      this.completedOn(todo.completedAt, context.timeZone, context.date),
    );
    return {
      date: context.date,
      members: [...context.members],
      open,
      completedToday,
      openCount: open.length,
      completedTodayCount: completedToday.length,
    };
  }

  async getTodo(session: Session, id: string): Promise<Todo> {
    const context = await this.context(session.seat);
    const entity = await this.requireTodo(id);
    if (entity.archivedAt) throw new TodoNotFoundError();
    return toTodoContract(entity, context.members);
  }

  saveChoreFromSession(
    session: Session,
    input: SaveChoreInput,
  ): Promise<Chore> {
    return this.saveChore(session, input);
  }

  async saveChore(session: Session, input: SaveChoreInput): Promise<Chore> {
    const existing = input.id ? await this.requireChore(input.id) : null;
    if (existing?.archivedAt) throw new ChoreNotFoundError();
    const id = existing?.id ?? createUlid();
    const createdBySeat = existing?.createdBySeat ?? this.seatOf(session.seat);
    const next = ChoreEntity.create({
      revision: existing?.revision ?? 0,
      chore: {
        id,
        name: input.name,
        notes: input.notes ?? existing?.notes ?? "",
        interval: input.interval,
        firstDueOn: input.firstDueOn,
        nextDueOn: existing
          ? await this.nextDueAfterEdit(existing, input)
          : input.firstDueOn,
        ownerSeat:
          input.ownerSeat === undefined
            ? (existing?.ownerSeat ?? null)
            : OwnerSeatValueObject.create(input.ownerSeat).seat,
        createdBySeat,
        archivedAt: null,
      },
    });
    await this.chores.save(
      next,
      this.expectedRevision(existing, input.revision),
    );
    return this.getChore(session, id);
  }

  archiveChoreFromSession(session: Session, id: string): Promise<ChoreBoard> {
    return this.archiveChore(session, id);
  }

  async archiveChore(session: Session, id: string): Promise<ChoreBoard> {
    const existing = await this.requireChore(id);
    if (existing.archivedAt) throw new ChoreNotFoundError();
    const context = await this.context(session.seat);
    await this.chores.save(
      existing.archive(this.schedule.localDateTime(context.timeZone)),
      existing.revision,
    );
    return this.getBoard(session);
  }

  saveTodoFromSession(session: Session, input: SaveTodoInput): Promise<Todo> {
    return this.saveTodo(session, input);
  }

  async saveTodo(session: Session, input: SaveTodoInput): Promise<Todo> {
    const existing = input.id ? await this.requireTodo(input.id) : null;
    if (existing?.archivedAt) throw new TodoNotFoundError();
    const id = existing?.id ?? createUlid();
    const createdBySeat = existing?.createdBySeat ?? this.seatOf(session.seat);
    const next = TodoEntity.create({
      revision: existing?.revision ?? 0,
      todo: {
        id,
        title: input.title,
        notes: input.notes ?? existing?.notes ?? "",
        dueOn:
          input.dueOn === undefined ? (existing?.dueOn ?? null) : input.dueOn,
        category:
          input.category === undefined
            ? (existing?.category ?? null)
            : input.category,
        ownerSeat:
          input.ownerSeat === undefined
            ? (existing?.ownerSeat ?? null)
            : OwnerSeatValueObject.create(input.ownerSeat).seat,
        createdBySeat,
        completedAt: existing?.completedAt ?? null,
        completedBySeat: existing?.completedBySeat ?? null,
        archivedAt: null,
      },
    });
    await this.todos.save(
      next,
      this.expectedRevision(existing, input.revision),
    );
    return this.getTodo(session, id);
  }

  archiveTodoFromSession(session: Session, id: string): Promise<TodoList> {
    return this.archiveTodo(session, id);
  }

  async archiveTodo(session: Session, id: string): Promise<TodoList> {
    const existing = await this.requireTodo(id);
    if (existing.archivedAt) throw new TodoNotFoundError();
    const context = await this.context(session.seat);
    await this.todos.save(
      existing.archive(this.schedule.localDateTime(context.timeZone)),
      existing.revision,
    );
    return this.listTodos(session);
  }

  async completeChore(session: Session, id: string): Promise<ChoreBoard> {
    const context = await this.context(session.seat);
    const existing = await this.requireChore(id);
    const nextDueOn = this.schedule.addInterval(
      context.date,
      existing.interval.snapshot(),
    );
    const completed = existing.complete(nextDueOn);
    const completion = ChoreCompletionEntity.create({
      id: createUlid(),
      choreId: existing.id,
      completedOn: context.date,
      completedBySeat: this.seatOf(session.seat),
      previousNextDueOn: existing.nextDueOn,
      completedAt: this.schedule.localDateTime(context.timeZone),
    });
    await this.unitOfWork.complete(completed, completion, existing.revision);
    return this.getBoard(session);
  }

  async undoCompleteChore(session: Session, id: string): Promise<ChoreBoard> {
    const existing = await this.requireChore(id);
    const history = await this.completions.findMany({
      where: { choreId: id },
    });
    const latest = history.at(-1);
    if (!latest) {
      throw new ChoresRuleViolationError(
        "That chore has no completion to undo.",
      );
    }
    const restored = existing.restoreDue(latest.previousNextDueOn);
    await this.unitOfWork.undo(restored, latest.id, existing.revision);
    return this.getBoard(session);
  }

  async assignChore(
    session: Session,
    id: string,
    ownerSeat: OwnerSeat,
  ): Promise<Chore> {
    const existing = await this.requireChore(id);
    const assigned = existing.assign(
      OwnerSeatValueObject.create(ownerSeat).seat,
    );
    await this.chores.save(assigned, existing.revision);
    return this.getChore(session, id);
  }

  async completeTodo(session: Session, id: string): Promise<TodoList> {
    const context = await this.context(session.seat);
    const existing = await this.requireTodo(id);
    const completed = existing.complete(
      this.schedule.localDateTime(context.timeZone),
      this.seatOf(session.seat),
    );
    await this.todos.save(completed, existing.revision);
    return this.listTodos(session);
  }

  async undoTodo(session: Session, id: string): Promise<TodoList> {
    const context = await this.context(session.seat);
    const existing = await this.requireTodo(id);
    if (
      !this.completedOn(existing.completedAt, context.timeZone, context.date)
    ) {
      throw new ChoresRuleViolationError(
        "Only a to-do completed today can be reopened.",
      );
    }
    await this.todos.save(existing.undo(), existing.revision);
    return this.listTodos(session);
  }

  async assignTodo(
    session: Session,
    id: string,
    ownerSeat: OwnerSeat,
  ): Promise<Todo> {
    const existing = await this.requireTodo(id);
    const assigned = existing.assign(
      OwnerSeatValueObject.create(ownerSeat).seat,
    );
    await this.todos.save(assigned, existing.revision);
    return this.getTodo(session, id);
  }

  async applyStagedPreview(
    seat: number,
    expectedRevision: number,
    payload: unknown,
  ): Promise<void> {
    const staged = payload as StagedChorePayload;
    if (staged?.action === "saveChore") {
      const existing = await this.chores.findOne({
        where: { id: staged.chore.id },
      });
      const entity = ChoreEntity.create({
        revision: expectedRevision,
        chore: {
          id: staged.chore.id,
          name: staged.chore.name,
          notes: staged.chore.notes ?? existing?.notes ?? "",
          interval: staged.chore.interval,
          firstDueOn: staged.chore.firstDueOn,
          nextDueOn: staged.chore.nextDueOn,
          ownerSeat:
            staged.chore.ownerSeat === undefined
              ? (existing?.ownerSeat ?? null)
              : staged.chore.ownerSeat,
          createdBySeat: staged.chore.createdBySeat ?? this.seatOf(seat),
          archivedAt: null,
        },
      });
      await this.chores.save(entity, expectedRevision);
      return;
    }
    if (staged?.action === "archiveChore") {
      const existing = await this.requireChore(staged.id);
      await this.chores.save(
        existing.archive(staged.archivedAt),
        expectedRevision,
      );
      return;
    }
    if (staged?.action === "saveTodo") {
      const existing = await this.todos.findOne({
        where: { id: staged.todo.id },
      });
      const entity = TodoEntity.create({
        revision: expectedRevision,
        todo: {
          id: staged.todo.id,
          title: staged.todo.title,
          notes: staged.todo.notes ?? existing?.notes ?? "",
          dueOn:
            staged.todo.dueOn === undefined
              ? (existing?.dueOn ?? null)
              : staged.todo.dueOn,
          category:
            staged.todo.category === undefined
              ? (existing?.category ?? null)
              : staged.todo.category,
          ownerSeat:
            staged.todo.ownerSeat === undefined
              ? (existing?.ownerSeat ?? null)
              : staged.todo.ownerSeat,
          createdBySeat: staged.todo.createdBySeat ?? this.seatOf(seat),
          completedAt: existing?.completedAt ?? null,
          completedBySeat: existing?.completedBySeat ?? null,
          archivedAt: null,
        },
      });
      await this.todos.save(entity, expectedRevision);
      return;
    }
    if (staged?.action === "archiveTodo") {
      const existing = await this.requireTodo(staged.id);
      await this.todos.save(
        existing.archive(staged.archivedAt),
        expectedRevision,
      );
      return;
    }
    throw new ChoresRuleViolationError("That chores preview is invalid.");
  }

  private expectedRevision(
    existing: { revision: number } | null,
    requested?: number,
  ): number {
    if (!existing) return 0;
    if (requested !== undefined && requested > 0) return requested;
    return existing.revision;
  }

  private async nextDueAfterEdit(
    existing: ChoreEntity,
    input: SaveChoreInput,
  ): Promise<string> {
    const history = await this.completions.findMany({
      where: { choreId: existing.id },
    });
    if (history.length === 0) return input.firstDueOn;
    return existing.nextDueOn;
  }

  private async activeChores(context: {
    date: string;
    members: readonly HouseholdMemberName[];
  }): Promise<Chore[]> {
    const entities = await this.chores.findMany({ where: { archived: false } });
    const mapped: Chore[] = [];
    for (const entity of entities) {
      mapped.push(await this.mapChore(entity, context));
    }
    return mapped;
  }

  private async activeTodos(context: {
    members: readonly HouseholdMemberName[];
  }): Promise<Todo[]> {
    const entities = await this.todos.findMany({ where: { archived: false } });
    return entities.map((entity) => toTodoContract(entity, context.members));
  }

  private async mapChore(
    entity: ChoreEntity,
    context: { date: string; members: readonly HouseholdMemberName[] },
  ): Promise<Chore> {
    const history = await this.completions.findMany({
      where: { choreId: entity.id },
    });
    return toChoreContract(
      entity,
      context.members,
      this.schedule,
      context.date,
      history.at(-1) ?? null,
    );
  }

  private async context(seat: number): Promise<{
    date: string;
    timeZone: string;
    members: readonly HouseholdMemberName[];
  }> {
    const [sean, kelly] = await Promise.all([
      this.settings.execute(new GetMemberSettingsQuery({ seat: 1 })),
      this.settings.execute(new GetMemberSettingsQuery({ seat: 2 })),
    ]);
    const current = seat === 2 ? kelly : sean;
    return {
      timeZone: current.preferences.timeZone,
      date: this.schedule.localToday(current.preferences.timeZone),
      members: [
        { seat: 1, displayName: sean.preferences.displayName },
        { seat: 2, displayName: kelly.preferences.displayName },
      ],
    };
  }

  private completedOn(
    completedAt: string | null,
    timeZone: string,
    today: string,
  ): boolean {
    if (!completedAt) return false;
    const local = DateTime.fromISO(completedAt, { setZone: true }).setZone(
      timeZone,
    );
    return local.toISODate() === today;
  }

  private async requireChore(id: string): Promise<ChoreEntity> {
    const entity = await this.chores.findOne({ where: { id } });
    if (!entity) throw new ChoreNotFoundError();
    return entity;
  }

  private async requireTodo(id: string): Promise<TodoEntity> {
    const entity = await this.todos.findOne({ where: { id } });
    if (!entity) throw new TodoNotFoundError();
    return entity;
  }

  private seatOf(seat: number): 1 | 2 {
    if (seat === 1 || seat === 2) return seat;
    throw new ChoresRuleViolationError("Unknown household member.");
  }
}
