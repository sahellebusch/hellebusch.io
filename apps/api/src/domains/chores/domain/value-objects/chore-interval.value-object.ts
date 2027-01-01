import { z } from "zod";
import { ChoresRuleViolationError } from "../errors/chores.error";
import type {
  ChoreIntervalRecord,
  ChoreIntervalUnit,
} from "../types/chores.types";

const intervalSchema = z.strictObject({
  count: z.number().int().min(1).max(365),
  unit: z.enum(["days", "weeks", "months"]),
});

export class ChoreIntervalValueObject {
  readonly count: number;
  readonly unit: ChoreIntervalUnit;

  private constructor(record: ChoreIntervalRecord) {
    this.count = record.count;
    this.unit = record.unit;
  }

  static create(input: unknown): ChoreIntervalValueObject {
    const parsed = intervalSchema.safeParse(input);
    if (!parsed.success) {
      throw new ChoresRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid chore interval.",
      );
    }
    return new ChoreIntervalValueObject(parsed.data);
  }

  snapshot(): ChoreIntervalRecord {
    return { count: this.count, unit: this.unit };
  }
}
