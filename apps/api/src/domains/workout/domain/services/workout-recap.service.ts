import type {
  WorkoutActivityRecord,
  WorkoutPersonalRecord,
  WorkoutSessionRecord,
} from "../types/workout.types";
import { WorkoutVolumeDomainService } from "./workout-volume.service";

const volume = new WorkoutVolumeDomainService();

export class WorkoutRecapDomainService {
  completedThisWeek(
    routineId: string,
    sessions: readonly Pick<WorkoutSessionRecord, "routineId" | "status">[],
  ): number {
    return sessions.filter(
      (session) => session.routineId === routineId && session.status === "done",
    ).length;
  }

  sessionRecap(
    session: WorkoutSessionRecord,
    records: WorkoutPersonalRecord[],
  ) {
    const workingVolume = volume.volume(session.logs);
    const warmupSets = session.logs.filter(
      (log) => log.setKind === "warmup" && log.voidedAt === null,
    ).length;
    return {
      workingVolume,
      warmupSets,
      records: records.filter((row) => row.sessionId === session.id),
    };
  }

  weekly(input: {
    weekStart: string;
    weekEnd: string;
    sessions: readonly WorkoutSessionRecord[];
    activities: readonly WorkoutActivityRecord[];
    records: readonly WorkoutPersonalRecord[];
    priorSessions: readonly WorkoutSessionRecord[];
    priorActivities: readonly WorkoutActivityRecord[];
  }) {
    const done = input.sessions.filter((row) => row.status === "done");
    const priorDone = input.priorSessions.filter(
      (row) => row.status === "done",
    );
    return {
      weekStart: input.weekStart,
      weekEnd: input.weekEnd,
      programSessionCount: done.length,
      oneOffCount: input.activities.length,
      frequency: done.length + input.activities.length,
      programVolume: done.reduce(
        (sum, row) => sum + volume.volume(row.logs),
        0,
      ),
      oneOffDurationSeconds: input.activities.reduce(
        (sum, row) => sum + (row.durationSeconds ?? 0),
        0,
      ),
      records: input.records.filter(
        (row) =>
          row.achievedAt.slice(0, 10) >= input.weekStart &&
          row.achievedAt.slice(0, 10) <= input.weekEnd,
      ),
      priorWeek: {
        frequency: priorDone.length + input.priorActivities.length,
        programVolume: priorDone.reduce(
          (sum, row) => sum + volume.volume(row.logs),
          0,
        ),
      },
      sessions: done.map((row) => ({
        id: row.id,
        routineName: row.routineName,
        performedOn: row.performedOn,
        volume: volume.volume(row.logs),
      })),
      activities: input.activities.map((row) => ({
        id: row.id,
        name: row.name,
        performedOn: row.performedOn,
        durationSeconds: row.durationSeconds,
        metrics: row.metrics,
        note: row.note,
      })),
    };
  }
}
