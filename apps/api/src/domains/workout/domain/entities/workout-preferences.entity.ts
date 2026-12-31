import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutRevision,
  assertWorkoutSeat,
  type WorkoutPreferencesRecord,
} from "../types/workout.types";

const preferencesSchema = z.strictObject({
  defaultRestSeconds: z.number().int().min(15).max(600),
});

export class WorkoutPreferencesEntity {
  readonly seat: number;
  readonly defaultRestSeconds: number;
  readonly revision: number;

  private constructor(props: WorkoutPreferencesRecord) {
    this.seat = props.seat;
    this.defaultRestSeconds = props.defaultRestSeconds;
    this.revision = props.revision;
  }

  static create(props: {
    seat: number;
    revision: number;
    defaultRestSeconds: unknown;
  }): WorkoutPreferencesEntity {
    assertWorkoutSeat(props.seat);
    assertWorkoutRevision(props.revision);
    const parsed = preferencesSchema.safeParse({
      defaultRestSeconds: props.defaultRestSeconds,
    });
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid workout preferences.",
      );
    }
    return new WorkoutPreferencesEntity({
      seat: props.seat,
      revision: props.revision,
      defaultRestSeconds: parsed.data.defaultRestSeconds,
    });
  }

  snapshot(): WorkoutPreferencesRecord {
    return {
      seat: this.seat,
      defaultRestSeconds: this.defaultRestSeconds,
      revision: this.revision,
    };
  }
}
