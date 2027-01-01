import { z } from "zod";
import { ChoresRuleViolationError } from "../errors/chores.error";
import {
  domainEntityId,
  type ChoreRecord,
  type OwnerSeat,
} from "../types/chores.types";
import { CalendarDateValueObject } from "../value-objects/calendar-date.value-object";
import { ChoreIntervalValueObject } from "../value-objects/chore-interval.value-object";
import { OwnerSeatValueObject } from "../value-objects/owner-seat.value-object";

const choreSchema = z.strictObject({
  id: domainEntityId,
  name: z.string().trim().min(1).max(80),
  notes: z.string().trim().max(1000),
  interval: z.unknown(),
  firstDueOn: z.string(),
  nextDueOn: z.string(),
  ownerSeat: z.unknown(),
  createdBySeat: z.union([z.literal(1), z.literal(2)]),
  archivedAt: z.string().nullable(),
});

export class ChoreEntity {
  readonly id: string;
  readonly name: string;
  readonly notes: string;
  readonly interval: ChoreIntervalValueObject;
  readonly firstDueOn: string;
  readonly nextDueOn: string;
  readonly ownerSeat: OwnerSeat;
  readonly createdBySeat: 1 | 2;
  readonly archivedAt: string | null;
  readonly revision: number;

  private constructor(props: {
    revision: number;
    chore: z.infer<typeof choreSchema>;
    interval: ChoreIntervalValueObject;
    ownerSeat: OwnerSeat;
  }) {
    this.id = props.chore.id;
    this.name = props.chore.name;
    this.notes = props.chore.notes;
    this.interval = props.interval;
    this.firstDueOn = props.chore.firstDueOn;
    this.nextDueOn = props.chore.nextDueOn;
    this.ownerSeat = props.ownerSeat;
    this.createdBySeat = props.chore.createdBySeat;
    this.archivedAt = props.chore.archivedAt;
    this.revision = props.revision;
  }

  static create(props: { revision: number; chore: unknown }): ChoreEntity {
    if (!Number.isInteger(props.revision) || props.revision < 0) {
      throw new ChoresRuleViolationError("Invalid chore revision.");
    }
    const parsed = choreSchema.safeParse(props.chore);
    if (!parsed.success) {
      throw new ChoresRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid chore.",
      );
    }
    CalendarDateValueObject.create(parsed.data.firstDueOn, "first due date");
    CalendarDateValueObject.create(parsed.data.nextDueOn, "next due date");
    return new ChoreEntity({
      revision: props.revision,
      chore: parsed.data,
      interval: ChoreIntervalValueObject.create(parsed.data.interval),
      ownerSeat: OwnerSeatValueObject.create(parsed.data.ownerSeat).seat,
    });
  }

  snapshot(): ChoreRecord {
    return {
      id: this.id,
      name: this.name,
      notes: this.notes,
      interval: this.interval.snapshot(),
      firstDueOn: this.firstDueOn,
      nextDueOn: this.nextDueOn,
      ownerSeat: this.ownerSeat,
      createdBySeat: this.createdBySeat,
      archivedAt: this.archivedAt,
      revision: this.revision,
    };
  }

  assign(ownerSeat: OwnerSeat): ChoreEntity {
    this.assertActive();
    return ChoreEntity.create({
      revision: this.revision,
      chore: { ...this.snapshotWithoutRevision(), ownerSeat },
    });
  }

  complete(nextDueOn: string): ChoreEntity {
    this.assertActive();
    return ChoreEntity.create({
      revision: this.revision,
      chore: { ...this.snapshotWithoutRevision(), nextDueOn },
    });
  }

  restoreDue(nextDueOn: string): ChoreEntity {
    this.assertActive();
    return ChoreEntity.create({
      revision: this.revision,
      chore: { ...this.snapshotWithoutRevision(), nextDueOn },
    });
  }

  archive(archivedAt: string): ChoreEntity {
    this.assertActive();
    return ChoreEntity.create({
      revision: this.revision,
      chore: { ...this.snapshotWithoutRevision(), archivedAt },
    });
  }

  private assertActive(): void {
    if (this.archivedAt) {
      throw new ChoresRuleViolationError("That chore is archived.");
    }
  }

  private snapshotWithoutRevision() {
    const { revision: _, ...rest } = this.snapshot();
    return rest;
  }
}
