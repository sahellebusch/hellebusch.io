import { createUlid } from "../../../../shared/ddd/ulid";
import { WorkoutRoutineAggregate } from "../aggregates/workout-routine.aggregate";
import { WorkoutExerciseEntity } from "../entities/workout-exercise.entity";
import { WorkoutPreferencesEntity } from "../entities/workout-preferences.entity";
import { WorkoutRuleViolationError } from "../errors/workout.error";
import type {
  DomainEffortKind,
  DomainLoadUnit,
  PlannedGroupInput,
  WorkoutExerciseRecord,
  WorkoutPreferencesRecord,
  WorkoutRoutineRecord,
  WorkoutSessionRecord,
} from "../types/workout.types";
import { nameKey } from "../types/workout.types";
import { WorkoutEffortDomainService } from "./workout-effort.service";

const effort = new WorkoutEffortDomainService();

export interface WorkoutPreviewChange {
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

export type StagedWorkoutPayload =
  | {
      type: "saveExercise";
      isNew: boolean;
      exercise: {
        id: string;
        name: string;
        notes: string;
        effortKind: DomainEffortKind;
        defaultSets: number | null;
        defaultReps: number | null;
        defaultHoldSeconds: number | null;
        defaultLoad: number | null;
        loadUnit: DomainLoadUnit | null;
        restSeconds: number | null;
      };
      historySummary: string;
    }
  | {
      type: "saveRoutine";
      isNew: boolean;
      id: string;
      name: string;
      daysPerWeek: number;
      groups: {
        id: string;
        kind: "straight" | "superset";
        sortOrder: number;
        exercises: {
          id: string;
          exerciseId: string;
          name: string;
          sortOrder: number;
          plannedWarmupSets: number;
          plannedSets: number;
          plannedReps: number | null;
          plannedHoldSeconds: number | null;
          plannedLoad: number | null;
          loadUnit: DomainLoadUnit;
          restSeconds: number | null;
          effortKind: DomainEffortKind;
          untilFailure: boolean;
        }[];
      }[];
      newExercises: {
        id: string;
        name: string;
        notes: string;
        effortKind: DomainEffortKind;
        defaultSets: number | null;
        defaultReps: number | null;
        defaultHoldSeconds: number | null;
        defaultLoad: number | null;
        loadUnit: DomainLoadUnit | null;
        restSeconds: number | null;
      }[];
      historySummary: string;
    }
  | {
      type: "updatePreferences";
      defaultRestSeconds: number;
      historySummary: string;
    };

export class WorkoutConfigurationDomainService {
  previewSaveExercise(
    existing: readonly WorkoutExerciseRecord[],
    input: {
      name: string;
      notes?: string;
      effortKind?: DomainEffortKind;
      defaultSets?: number;
      defaultReps?: number;
      defaultHoldSeconds?: number;
      defaultLoad?: number;
      loadUnit?: DomainLoadUnit;
      restSeconds?: number | null;
    },
  ) {
    const match = existing.find((row) => row.nameKey === nameKey(input.name));
    const effortKind =
      input.effortKind ??
      match?.effortKind ??
      (input.defaultHoldSeconds != null ? "hold" : "reps");
    const exercise = {
      id: match?.id ?? createUlid(),
      name: input.name.trim(),
      notes: input.notes ?? match?.notes ?? "",
      effortKind,
      defaultSets: input.defaultSets ?? match?.defaultSets ?? null,
      defaultReps:
        effortKind === "hold"
          ? null
          : (input.defaultReps ?? match?.defaultReps ?? null),
      defaultHoldSeconds:
        effortKind === "reps"
          ? null
          : (input.defaultHoldSeconds ?? match?.defaultHoldSeconds ?? null),
      defaultLoad: input.defaultLoad ?? match?.defaultLoad ?? null,
      loadUnit: input.loadUnit ?? match?.loadUnit ?? null,
      restSeconds:
        input.restSeconds === undefined
          ? (match?.restSeconds ?? null)
          : input.restSeconds,
    };
    WorkoutExerciseEntity.create({
      revision: match?.revision ?? 0,
      exercise,
    });
    return {
      action: "saveExercise",
      expectedRevision: match?.revision ?? 0,
      title: match ? `Update ${exercise.name}` : `Save ${exercise.name}`,
      changes: [
        {
          label: "Exercise",
          before: match ? match.name : "None",
          after: exercise.name,
        },
      ],
      payload: {
        type: "saveExercise" as const,
        isNew: !match,
        exercise,
        historySummary: match
          ? `Updated exercise ${exercise.name}`
          : `Saved exercise ${exercise.name}`,
      } satisfies StagedWorkoutPayload,
    };
  }

  previewSaveRoutine(
    seat: number,
    exercises: readonly WorkoutExerciseRecord[],
    routines: readonly WorkoutRoutineRecord[],
    input: {
      name: string;
      daysPerWeek?: number;
      groups?: PlannedGroupInput[];
    },
  ) {
    const match = routines.find((row) => row.nameKey === nameKey(input.name));
    if (!match && (!input.daysPerWeek || !input.groups)) {
      throw new WorkoutRuleViolationError(
        "A new routine needs days per week and exercises.",
      );
    }
    const newExercises: Extract<
      StagedWorkoutPayload,
      { type: "saveRoutine" }
    >["newExercises"] = [];
    const library = [...exercises];
    const sourceGroups =
      input.groups ??
      match!.groups.map((group) => ({
        kind: group.kind,
        exercises: group.exercises.map((exercise) => ({
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          plannedLoad: exercise.plannedLoad,
          loadUnit: exercise.loadUnit,
          restSeconds: exercise.restSeconds,
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
        })),
      }));

    const groups = sourceGroups.map((group, groupIndex) => ({
      id: createUlid(),
      kind: group.kind,
      sortOrder: groupIndex,
      exercises: group.exercises.map((exercise, exerciseIndex) => {
        const found =
          (exercise.exerciseId &&
            library.find((row) => row.id === exercise.exerciseId)) ||
          library.find((row) => row.nameKey === nameKey(exercise.name));
        const exerciseId = found?.id ?? createUlid();
        const target = effort.resolveTarget({
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          fallback: found
            ? {
                effortKind: found.effortKind,
                defaultReps: found.defaultReps,
                defaultHoldSeconds: found.defaultHoldSeconds,
              }
            : undefined,
        });
        if (found && found.effortKind !== target.effortKind) {
          throw new WorkoutRuleViolationError(
            "A saved exercise keeps its reps or hold kind.",
          );
        }
        if (!found) {
          const created = {
            id: exerciseId,
            name: exercise.name.trim(),
            notes: "",
            effortKind: target.effortKind,
            defaultSets: exercise.plannedSets,
            defaultReps: target.plannedReps,
            defaultHoldSeconds: target.plannedHoldSeconds,
            defaultLoad: exercise.plannedLoad ?? null,
            loadUnit: exercise.loadUnit ?? "lb",
            restSeconds: exercise.restSeconds ?? null,
          };
          newExercises.push(created);
          library.push({
            ...created,
            nameKey: nameKey(created.name),
            revision: 0,
          });
        }
        return {
          id: createUlid(),
          exerciseId,
          name: found?.name ?? exercise.name.trim(),
          sortOrder: exerciseIndex,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: target.plannedReps,
          plannedHoldSeconds: target.plannedHoldSeconds,
          plannedLoad:
            exercise.plannedLoad === undefined
              ? (found?.defaultLoad ?? null)
              : exercise.plannedLoad,
          loadUnit: exercise.loadUnit ?? found?.loadUnit ?? "lb",
          restSeconds: exercise.restSeconds ?? found?.restSeconds ?? null,
          effortKind: target.effortKind,
          untilFailure: target.untilFailure,
        };
      }),
    }));

    const routine = {
      id: match?.id ?? createUlid(),
      name: input.name.trim(),
      daysPerWeek: input.daysPerWeek ?? match!.daysPerWeek,
      groups,
    };
    WorkoutRoutineAggregate.create({
      seat,
      revision: match?.revision ?? 0,
      routine,
    });
    return {
      action: "saveRoutine",
      expectedRevision: match?.revision ?? 0,
      title: match ? `Update ${routine.name}` : `Save ${routine.name}`,
      changes: [
        {
          label: "Routine",
          before: match
            ? `${match.name} · ${match.daysPerWeek} days per week`
            : "None",
          after: `${routine.name} · ${routine.daysPerWeek} days per week`,
        },
      ],
      payload: {
        type: "saveRoutine" as const,
        isNew: !match,
        ...routine,
        newExercises,
        historySummary: match
          ? `Updated routine ${routine.name}`
          : `Saved routine ${routine.name}`,
      } satisfies StagedWorkoutPayload,
    };
  }

  planSessionUpdate(
    _seat: number,
    exercises: readonly WorkoutExerciseRecord[],
    groups: readonly PlannedGroupInput[],
  ) {
    const newExercises: WorkoutExerciseEntity[] = [];
    const library = [...exercises];
    const planned = groups.map((group, groupIndex) => ({
      id: createUlid(),
      kind: group.kind,
      sortOrder: groupIndex,
      source: "user" as const,
      exercises: group.exercises.map((exercise, exerciseIndex) => {
        const found =
          (exercise.exerciseId &&
            library.find((row) => row.id === exercise.exerciseId)) ||
          library.find((row) => row.nameKey === nameKey(exercise.name));
        const exerciseId = found?.id ?? createUlid();
        const target = effort.resolveTarget({
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          fallback: found
            ? {
                effortKind: found.effortKind,
                defaultReps: found.defaultReps,
                defaultHoldSeconds: found.defaultHoldSeconds,
              }
            : undefined,
        });
        if (found && found.effortKind !== target.effortKind) {
          throw new WorkoutRuleViolationError(
            "A saved exercise keeps its reps or hold kind.",
          );
        }
        if (!found) {
          const created = WorkoutExerciseEntity.create({
            revision: 0,
            exercise: {
              id: exerciseId,
              name: exercise.name,
              notes: "",
              effortKind: target.effortKind,
              defaultSets: exercise.plannedSets,
              defaultReps: target.plannedReps,
              defaultHoldSeconds: target.plannedHoldSeconds,
              defaultLoad: exercise.plannedLoad ?? null,
              loadUnit: exercise.loadUnit ?? "lb",
              restSeconds: exercise.restSeconds ?? null,
            },
          });
          newExercises.push(created);
          library.push(created.snapshot());
        }
        return {
          id: createUlid(),
          exerciseId,
          name: found?.name ?? exercise.name,
          sortOrder: exerciseIndex,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: target.plannedReps,
          plannedHoldSeconds: target.plannedHoldSeconds,
          plannedLoad: exercise.plannedLoad ?? null,
          loadUnit: (exercise.loadUnit ??
            found?.loadUnit ??
            "lb") as DomainLoadUnit,
          restSeconds: exercise.restSeconds ?? found?.restSeconds ?? null,
          effortKind: target.effortKind,
          untilFailure: target.untilFailure,
          source: "user" as const,
        };
      }),
    }));
    return { groups: planned, newExercises };
  }

  assertNoActiveSession(
    sessions: readonly Pick<WorkoutSessionRecord, "status">[],
  ): void {
    if (sessions.some((session) => session.status === "in_progress")) {
      throw new WorkoutRuleViolationError(
        "Finish the workout already in progress first.",
      );
    }
  }

  assertOneSessionPerDay(
    sessions: readonly Pick<WorkoutSessionRecord, "status" | "performedOn">[],
    today: string,
  ): void {
    this.assertNoActiveSession(sessions);
    if (sessions.some((session) => session.performedOn === today)) {
      throw new WorkoutRuleViolationError("You already trained today.");
    }
  }

  selectPreviousCompletedSession(
    sessions: readonly WorkoutSessionRecord[],
  ): WorkoutSessionRecord | undefined {
    return [...sessions].sort((left, right) => {
      const byDate = right.performedOn.localeCompare(left.performedOn);
      if (byDate !== 0) return byDate;
      return (right.finalizedAt ?? right.startedAt ?? "").localeCompare(
        left.finalizedAt ?? left.startedAt ?? "",
      );
    })[0];
  }

  planSessionStart(
    routine: WorkoutRoutineRecord,
    previous?: WorkoutSessionRecord,
  ) {
    const priorByExercise = new Map(
      previous?.groups.flatMap((group) =>
        group.exercises.map((exercise) => [exercise.exerciseId, exercise]),
      ) ?? [],
    );
    return routine.groups.map((group) => ({
      kind: group.kind,
      exercises: group.exercises.map((exercise) => {
        const prior = priorByExercise.get(exercise.exerciseId);
        const lastWorking = previous?.logs
          .filter(
            (log) =>
              log.exerciseId === exercise.exerciseId &&
              log.setKind === "working" &&
              log.voidedAt === null,
          )
          .at(-1);
        return {
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          plannedWarmupSets:
            prior?.plannedWarmupSets ?? exercise.plannedWarmupSets,
          plannedSets: prior?.plannedSets ?? exercise.plannedSets,
          plannedReps: exercise.untilFailure
            ? null
            : (lastWorking?.reps ?? prior?.plannedReps ?? exercise.plannedReps),
          plannedHoldSeconds: exercise.untilFailure
            ? null
            : (lastWorking?.holdSeconds ??
              prior?.plannedHoldSeconds ??
              exercise.plannedHoldSeconds),
          plannedLoad:
            lastWorking?.load ?? prior?.plannedLoad ?? exercise.plannedLoad,
          loadUnit:
            lastWorking?.loadUnit ?? prior?.loadUnit ?? exercise.loadUnit,
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
        };
      }),
    }));
  }

  learnedRoutineLoads(
    routine: WorkoutRoutineRecord,
    session: WorkoutSessionRecord,
  ) {
    let changed = false;
    const groups = routine.groups.map((group) => ({
      id: group.id,
      kind: group.kind,
      sortOrder: group.sortOrder,
      exercises: group.exercises.map((exercise) => {
        const planned = {
          id: exercise.id,
          exerciseId: exercise.exerciseId,
          name: exercise.name,
          sortOrder: exercise.sortOrder,
          plannedWarmupSets: exercise.plannedWarmupSets,
          plannedSets: exercise.plannedSets,
          plannedReps: exercise.plannedReps,
          plannedHoldSeconds: exercise.plannedHoldSeconds,
          plannedLoad: exercise.plannedLoad,
          loadUnit: exercise.loadUnit,
          restSeconds: exercise.restSeconds,
          effortKind: exercise.effortKind,
          untilFailure: exercise.untilFailure,
        };
        if (exercise.plannedLoad !== null) return planned;
        const last = session.logs
          .filter(
            (log) =>
              log.exerciseId === exercise.exerciseId &&
              log.setKind === "working" &&
              log.voidedAt === null,
          )
          .at(-1);
        if (!last) return planned;
        changed = true;
        return {
          ...planned,
          plannedLoad: last.load,
          loadUnit: last.loadUnit,
        };
      }),
    }));
    return { changed, groups };
  }

  previewPreferences(
    current: WorkoutPreferencesRecord,
    defaultRestSeconds: number,
  ) {
    WorkoutPreferencesEntity.create({
      seat: current.seat,
      revision: current.revision,
      defaultRestSeconds,
    });
    return {
      action: "updatePreferences",
      expectedRevision: current.revision,
      title: "Update workout rest timer",
      changes: [
        {
          label: "Default rest",
          before: `${current.defaultRestSeconds}s`,
          after: `${defaultRestSeconds}s`,
        },
      ],
      payload: {
        type: "updatePreferences" as const,
        defaultRestSeconds,
        historySummary: `Set default rest to ${defaultRestSeconds}s`,
      } satisfies StagedWorkoutPayload,
    };
  }
}
