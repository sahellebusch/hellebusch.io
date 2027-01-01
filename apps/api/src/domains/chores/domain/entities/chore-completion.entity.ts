import { z } from "zod";
import { ChoresRuleViolationError } from "../errors/chores.error";
import {
  domainEntityId,
  type ChoreCompletionRecord,
} from "../types/chores.types";
import { CalendarDateValueObject } from "../value-objects/calendar-date.value-object";

const completionSchema = z.strictObject({
  id: domainEntityId,
  choreId: domainEntityId,
  completedOn: z.string(),
  completedBySeat: z.union([z.literal(1), z.literal(2)]),
  previousNextDueOn: z.string(),
  completedAt: z.string().min(1),
});

export class ChoreCompletionEntity {
  readonly id: string;
  readonly choreId: string;
  readonly completedOn: string;
  readonly completedBySeat: 1 | 2;
  readonly previousNextDueOn: string;
  readonly completedAt: string;

  private constructor(record: ChoreCompletionRecord) {
    this.id = record.id;
    this.choreId = record.choreId;
    this.completedOn = record.completedOn;
    this.completedBySeat = record.completedBySeat;
    this.previousNextDueOn = record.previousNextDueOn;
    this.completedAt = record.completedAt;
  }

  static create(input: unknown): ChoreCompletionEntity {
    const parsed = completionSchema.safeParse(input);
    if (!parsed.success) {
      throw new ChoresRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid chore completion.",
      );
    }
    CalendarDateValueObject.create(parsed.data.completedOn, "completion date");
    CalendarDateValueObject.create(
      parsed.data.previousNextDueOn,
      "previous due date",
    );
    return new ChoreCompletionEntity(parsed.data);
  }

  snapshot(): ChoreCompletionRecord {
    return {
      id: this.id,
      choreId: this.choreId,
      completedOn: this.completedOn,
      completedBySeat: this.completedBySeat,
      previousNextDueOn: this.previousNextDueOn,
      completedAt: this.completedAt,
    };
  }
}
