import { ChoresRuleViolationError } from "../errors/chores.error";
import type { OwnerSeat } from "../types/chores.types";

export class OwnerSeatValueObject {
  readonly seat: OwnerSeat;

  private constructor(seat: OwnerSeat) {
    this.seat = seat;
  }

  static create(value: unknown): OwnerSeatValueObject {
    if (value === null || value === undefined) {
      return new OwnerSeatValueObject(null);
    }
    if (value === 1 || value === 2) {
      return new OwnerSeatValueObject(value);
    }
    throw new ChoresRuleViolationError(
      "Assign the chore to Sean, Kelly, or leave it unassigned.",
    );
  }
}
