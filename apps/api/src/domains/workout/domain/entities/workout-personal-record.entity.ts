import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutSeat,
  domainEntityId,
  type WorkoutPersonalRecord,
} from "../types/workout.types";

const personalRecordSchema = z
  .strictObject({
    id: domainEntityId,
    kind: z.enum(["exercise_volume", "session_volume"]),
    exerciseId: domainEntityId.nullable(),
    sessionId: domainEntityId,
    value: z.number().min(0),
    achievedAt: z.string().min(1),
  })
  .refine(
    (record) =>
      record.kind === "session_volume"
        ? record.exerciseId === null
        : record.exerciseId !== null,
    "An exercise record needs an exercise. A session record has none.",
  );

export class WorkoutPersonalRecordEntity {
  readonly id: string;
  readonly seat: number;
  readonly kind: "exercise_volume" | "session_volume";
  readonly exerciseId: string | null;
  readonly sessionId: string;
  readonly value: number;
  readonly achievedAt: string;

  private constructor(props: WorkoutPersonalRecord) {
    this.id = props.id;
    this.seat = props.seat;
    this.kind = props.kind;
    this.exerciseId = props.exerciseId;
    this.sessionId = props.sessionId;
    this.value = props.value;
    this.achievedAt = props.achievedAt;
  }

  static create(props: {
    seat: number;
    record: unknown;
  }): WorkoutPersonalRecordEntity {
    assertWorkoutSeat(props.seat);
    const parsed = personalRecordSchema.safeParse(props.record);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid personal record.",
      );
    }
    return new WorkoutPersonalRecordEntity({
      seat: props.seat,
      ...parsed.data,
    });
  }

  snapshot(): WorkoutPersonalRecord {
    return {
      id: this.id,
      seat: this.seat,
      kind: this.kind,
      exerciseId: this.exerciseId,
      sessionId: this.sessionId,
      value: this.value,
      achievedAt: this.achievedAt,
    };
  }
}
