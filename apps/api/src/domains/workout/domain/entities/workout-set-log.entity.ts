import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import {
  assertWorkoutSeat,
  domainEntityId,
  domainLoadUnits,
  domainSetKinds,
  type WorkoutSetLogRecord,
} from "../types/workout.types";

const setLogSchema = z
  .strictObject({
    id: domainEntityId,
    sessionId: domainEntityId,
    groupId: domainEntityId,
    exerciseId: domainEntityId,
    setIndex: z.number().int().min(0),
    setKind: z.enum(domainSetKinds),
    reps: z.number().int().min(0).max(200).nullable(),
    holdSeconds: z.number().int().min(1).max(3600).nullable(),
    load: z.number().min(0).max(10_000),
    loadUnit: z.enum(domainLoadUnits),
    note: z.string().max(240),
    loggedAt: z.string(),
    correctsLogId: domainEntityId.nullable(),
    voidedAt: z.string().nullable(),
  })
  .refine(
    (log) =>
      (log.reps !== null && log.holdSeconds === null) ||
      (log.reps === null && log.holdSeconds !== null),
    "A set logs either reps or hold seconds.",
  );

export class WorkoutSetLogEntity {
  readonly id: string;
  readonly seat: number;
  readonly sessionId: string;
  readonly groupId: string;
  readonly exerciseId: string;
  readonly setIndex: number;
  readonly setKind: "warmup" | "working";
  readonly reps: number | null;
  readonly holdSeconds: number | null;
  readonly load: number;
  readonly loadUnit: "lb" | "kg";
  readonly note: string;
  readonly loggedAt: string;
  readonly correctsLogId: string | null;
  readonly voidedAt: string | null;

  private constructor(props: WorkoutSetLogRecord) {
    this.id = props.id;
    this.seat = props.seat;
    this.sessionId = props.sessionId;
    this.groupId = props.groupId;
    this.exerciseId = props.exerciseId;
    this.setIndex = props.setIndex;
    this.setKind = props.setKind;
    this.reps = props.reps;
    this.holdSeconds = props.holdSeconds;
    this.load = props.load;
    this.loadUnit = props.loadUnit;
    this.note = props.note;
    this.loggedAt = props.loggedAt;
    this.correctsLogId = props.correctsLogId;
    this.voidedAt = props.voidedAt;
  }

  static create(props: { seat: number; log: unknown }): WorkoutSetLogEntity {
    assertWorkoutSeat(props.seat);
    const parsed = setLogSchema.safeParse(props.log);
    if (!parsed.success) {
      throw new WorkoutRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid set log.",
      );
    }
    return new WorkoutSetLogEntity({
      seat: props.seat,
      ...parsed.data,
    });
  }

  snapshot(): WorkoutSetLogRecord {
    return {
      id: this.id,
      seat: this.seat,
      sessionId: this.sessionId,
      groupId: this.groupId,
      exerciseId: this.exerciseId,
      setIndex: this.setIndex,
      setKind: this.setKind,
      reps: this.reps,
      holdSeconds: this.holdSeconds,
      load: this.load,
      loadUnit: this.loadUnit,
      note: this.note,
      loggedAt: this.loggedAt,
      correctsLogId: this.correctsLogId,
      voidedAt: this.voidedAt,
    };
  }
}
