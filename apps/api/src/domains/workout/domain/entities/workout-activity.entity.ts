import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutSeat,
  domainEntityId,
  domainWorkoutName,
  nameKey,
  type WorkoutActivityRecord,
} from "../types/workout.types";

const activitySchema = z.strictObject({
  id: domainEntityId,
  name: domainWorkoutName,
  performedOn: z.string().min(1),
  durationSeconds: z.number().int().min(1).max(86_400).nullable(),
  metrics: z
    .strictObject({
      distance: z.number().positive().max(10_000).optional(),
      rounds: z.number().int().min(1).max(1000).optional(),
    })
    .nullable(),
  note: z.string().max(240).nullable(),
  createdAt: z.string().min(1),
});

export class WorkoutActivityEntity {
  readonly id: string;
  readonly seat: number;
  readonly name: string;
  readonly nameKey: string;
  readonly performedOn: string;
  readonly durationSeconds: number | null;
  readonly note: string | null;
  readonly createdAt: string;
  private readonly storedMetrics: { distance?: number; rounds?: number } | null;

  private constructor(props: WorkoutActivityRecord) {
    this.id = props.id;
    this.seat = props.seat;
    this.name = props.name;
    this.nameKey = props.nameKey;
    this.performedOn = props.performedOn;
    this.durationSeconds = props.durationSeconds;
    this.storedMetrics = props.metrics ? structuredClone(props.metrics) : null;
    this.note = props.note;
    this.createdAt = props.createdAt;
  }

  get metrics(): { distance?: number; rounds?: number } | null {
    return this.storedMetrics ? structuredClone(this.storedMetrics) : null;
  }

  static create(props: {
    seat: number;
    activity: unknown;
  }): WorkoutActivityEntity {
    assertWorkoutSeat(props.seat);
    const parsed = activitySchema.safeParse(props.activity);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid activity.",
      );
    }
    return new WorkoutActivityEntity({
      seat: props.seat,
      nameKey: nameKey(parsed.data.name),
      ...parsed.data,
    });
  }

  snapshot(): WorkoutActivityRecord {
    return {
      id: this.id,
      seat: this.seat,
      name: this.name,
      nameKey: this.nameKey,
      performedOn: this.performedOn,
      durationSeconds: this.durationSeconds,
      metrics: this.metrics,
      note: this.note,
      createdAt: this.createdAt,
    };
  }
}
