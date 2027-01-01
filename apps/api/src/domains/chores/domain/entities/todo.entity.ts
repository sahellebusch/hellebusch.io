import { z } from "zod";
import { ChoresRuleViolationError } from "../errors/chores.error";
import {
  domainEntityId,
  type OwnerSeat,
  type TodoCategory,
  type TodoRecord,
} from "../types/chores.types";
import { CalendarDateValueObject } from "../value-objects/calendar-date.value-object";
import { OwnerSeatValueObject } from "../value-objects/owner-seat.value-object";

const todoSchema = z.strictObject({
  id: domainEntityId,
  title: z.string().trim().min(1).max(80),
  notes: z.string().trim().max(1000),
  dueOn: z.string().nullable(),
  category: z.enum(["errand", "home", "kitchen", "household"]).nullable(),
  ownerSeat: z.unknown(),
  createdBySeat: z.union([z.literal(1), z.literal(2)]),
  completedAt: z.string().nullable(),
  completedBySeat: z.union([z.literal(1), z.literal(2)]).nullable(),
  archivedAt: z.string().nullable(),
});

export class TodoEntity {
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

  private constructor(props: {
    revision: number;
    todo: z.infer<typeof todoSchema>;
    ownerSeat: OwnerSeat;
  }) {
    this.id = props.todo.id;
    this.title = props.todo.title;
    this.notes = props.todo.notes;
    this.dueOn = props.todo.dueOn;
    this.category = props.todo.category;
    this.ownerSeat = props.ownerSeat;
    this.createdBySeat = props.todo.createdBySeat;
    this.completedAt = props.todo.completedAt;
    this.completedBySeat = props.todo.completedBySeat;
    this.archivedAt = props.todo.archivedAt;
    this.revision = props.revision;
  }

  static create(props: { revision: number; todo: unknown }): TodoEntity {
    if (!Number.isInteger(props.revision) || props.revision < 0) {
      throw new ChoresRuleViolationError("Invalid to-do revision.");
    }
    const parsed = todoSchema.safeParse(props.todo);
    if (!parsed.success) {
      throw new ChoresRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid to-do.",
      );
    }
    if (parsed.data.dueOn) {
      CalendarDateValueObject.create(parsed.data.dueOn, "due date");
    }
    if (
      (parsed.data.completedAt === null) !==
      (parsed.data.completedBySeat === null)
    ) {
      throw new ChoresRuleViolationError(
        "A completed to-do needs both a time and a member.",
      );
    }
    return new TodoEntity({
      revision: props.revision,
      todo: parsed.data,
      ownerSeat: OwnerSeatValueObject.create(parsed.data.ownerSeat).seat,
    });
  }

  snapshot(): TodoRecord {
    return {
      id: this.id,
      title: this.title,
      notes: this.notes,
      dueOn: this.dueOn,
      category: this.category,
      ownerSeat: this.ownerSeat,
      createdBySeat: this.createdBySeat,
      completedAt: this.completedAt,
      completedBySeat: this.completedBySeat,
      archivedAt: this.archivedAt,
      revision: this.revision,
    };
  }

  assign(ownerSeat: OwnerSeat): TodoEntity {
    this.assertActive();
    return TodoEntity.create({
      revision: this.revision,
      todo: { ...this.snapshotWithoutRevision(), ownerSeat },
    });
  }

  complete(completedAt: string, completedBySeat: 1 | 2): TodoEntity {
    this.assertActive();
    if (this.completedAt) {
      throw new ChoresRuleViolationError("That to-do is already done.");
    }
    return TodoEntity.create({
      revision: this.revision,
      todo: {
        ...this.snapshotWithoutRevision(),
        completedAt,
        completedBySeat,
      },
    });
  }

  undo(): TodoEntity {
    this.assertActive();
    if (!this.completedAt) {
      throw new ChoresRuleViolationError("That to-do is still open.");
    }
    return TodoEntity.create({
      revision: this.revision,
      todo: {
        ...this.snapshotWithoutRevision(),
        completedAt: null,
        completedBySeat: null,
      },
    });
  }

  archive(archivedAt: string): TodoEntity {
    this.assertActive();
    return TodoEntity.create({
      revision: this.revision,
      todo: { ...this.snapshotWithoutRevision(), archivedAt },
    });
  }

  private assertActive(): void {
    if (this.archivedAt) {
      throw new ChoresRuleViolationError("That to-do is archived.");
    }
  }

  private snapshotWithoutRevision() {
    const { revision: _, ...rest } = this.snapshot();
    return rest;
  }
}
