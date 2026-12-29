import type {
  DomainLoadUnit,
  WorkoutPersonalRecord,
  WorkoutSetLogRecord,
} from "../types/workout.types";

export class WorkoutVolumeDomainService {
  workingLogs<T extends { setKind: string; voidedAt: string | null }>(
    logs: readonly T[],
  ) {
    return logs.filter(
      (log) => log.setKind === "working" && log.voidedAt === null,
    );
  }

  volume(
    logs: readonly {
      setKind: string;
      voidedAt: string | null;
      reps: number | null;
      holdSeconds?: number | null;
      load: number;
    }[],
  ): number {
    return this.workingLogs(logs).reduce(
      (sum, log) => sum + (log.reps ?? log.holdSeconds ?? 0) * log.load,
      0,
    );
  }

  exerciseVolume(
    logs: readonly Pick<
      WorkoutSetLogRecord,
      "setKind" | "voidedAt" | "reps" | "holdSeconds" | "load" | "exerciseId"
    >[],
    exerciseId: string,
  ): number {
    return this.volume(logs.filter((log) => log.exerciseId === exerciseId));
  }

  restSeconds(input: {
    exerciseRest: number | null;
    sessionRest: number | null;
    defaultRest: number;
  }): number {
    return input.exerciseRest ?? input.sessionRest ?? input.defaultRest;
  }

  newlyBrokenRecords(input: {
    seat: number;
    sessionId: string;
    exerciseId: string;
    exerciseVolume: number;
    sessionVolume?: number;
    existing: readonly WorkoutPersonalRecord[];
    achievedAt: string;
    createId: () => string;
  }): {
    records: WorkoutPersonalRecord[];
    celebrations: {
      kind: "exercise_volume" | "session_volume";
      exerciseId: string | null;
      value: number;
      previousValue: number | null;
    }[];
  } {
    const records: WorkoutPersonalRecord[] = [];
    const celebrations: {
      kind: "exercise_volume" | "session_volume";
      exerciseId: string | null;
      value: number;
      previousValue: number | null;
    }[] = [];

    const priorExercise = input.existing.find(
      (row) =>
        row.kind === "exercise_volume" && row.exerciseId === input.exerciseId,
    );
    if (!priorExercise || input.exerciseVolume > priorExercise.value) {
      if (input.exerciseVolume > 0) {
        records.push({
          id: priorExercise?.id ?? input.createId(),
          seat: input.seat,
          kind: "exercise_volume",
          exerciseId: input.exerciseId,
          sessionId: input.sessionId,
          value: input.exerciseVolume,
          achievedAt: input.achievedAt,
        });
        if (priorExercise) {
          celebrations.push({
            kind: "exercise_volume",
            exerciseId: input.exerciseId,
            value: input.exerciseVolume,
            previousValue: priorExercise.value,
          });
        }
      }
    }

    if (input.sessionVolume !== undefined) {
      const priorSession = input.existing.find(
        (row) => row.kind === "session_volume",
      );
      if (
        input.sessionVolume > 0 &&
        (!priorSession || input.sessionVolume > priorSession.value)
      ) {
        records.push({
          id: priorSession?.id ?? input.createId(),
          seat: input.seat,
          kind: "session_volume",
          exerciseId: null,
          sessionId: input.sessionId,
          value: input.sessionVolume,
          achievedAt: input.achievedAt,
        });
        if (priorSession) {
          celebrations.push({
            kind: "session_volume",
            exerciseId: null,
            value: input.sessionVolume,
            previousValue: priorSession.value,
          });
        }
      }
    }

    return { records, celebrations };
  }

  lastWorkingBaseline(
    logs: readonly {
      reps: number | null;
      holdSeconds: number | null;
      load: number;
      loadUnit: DomainLoadUnit;
      setKind: string;
      voidedAt: string | null;
    }[],
  ) {
    return this.workingLogs(logs).map((log) => ({
      reps: log.reps,
      holdSeconds: log.holdSeconds,
      load: log.load,
      loadUnit: log.loadUnit,
    }));
  }
}
