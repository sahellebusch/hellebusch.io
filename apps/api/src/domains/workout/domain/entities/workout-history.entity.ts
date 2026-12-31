import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutSeat,
  domainEntityId,
  domainHistoryKinds,
  type WorkoutHistoryRecord,
} from "../types/workout.types";

const historySchema = z.strictObject({
  id: domainEntityId,
  kind: z.enum(domainHistoryKinds),
  at: z.string().min(1),
  summary: z.string().min(1),
  exerciseId: domainEntityId.nullable(),
  routineId: domainEntityId.nullable(),
  sessionId: domainEntityId.nullable(),
  activityId: domainEntityId.nullable(),
});

export class WorkoutHistoryEntity {
  readonly id: string;
  readonly seat: number;
  readonly kind: WorkoutHistoryRecord["kind"];
  readonly at: string;
  readonly summary: string;
  readonly exerciseId: string | null;
  readonly routineId: string | null;
  readonly sessionId: string | null;
  readonly activityId: string | null;

  private constructor(props: WorkoutHistoryRecord) {
    this.id = props.id;
    this.seat = props.seat;
    this.kind = props.kind;
    this.at = props.at;
    this.summary = props.summary;
    this.exerciseId = props.exerciseId;
    this.routineId = props.routineId;
    this.sessionId = props.sessionId;
    this.activityId = props.activityId;
  }

  static create(props: { seat: number; event: unknown }): WorkoutHistoryEntity {
    assertWorkoutSeat(props.seat);
    const parsed = historySchema.safeParse(props.event);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid workout history event.",
      );
    }
    return new WorkoutHistoryEntity({
      seat: props.seat,
      ...parsed.data,
    });
  }

  snapshot(): WorkoutHistoryRecord {
    return {
      id: this.id,
      seat: this.seat,
      kind: this.kind,
      at: this.at,
      summary: this.summary,
      exerciseId: this.exerciseId,
      routineId: this.routineId,
      sessionId: this.sessionId,
      activityId: this.activityId,
    };
  }
}
