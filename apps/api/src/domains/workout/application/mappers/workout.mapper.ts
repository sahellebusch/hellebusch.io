import type {
  PersonalRecord,
  SessionRecap,
  WeeklyRecap,
  WorkoutExercise,
  WorkoutPreferences,
  WorkoutRoutine,
  WorkoutSession,
  WorkoutSuggestion,
  WorkoutToday,
} from "@house/contract";
import type {
  WorkoutExerciseRecord,
  WorkoutHistoryRecord,
  WorkoutPersonalRecord,
  WorkoutPreferencesRecord,
  WorkoutRoutineRecord,
  WorkoutSessionRecord,
  WorkoutSuggestionRecord,
} from "../../domain/types/workout.types";

export function toPreferencesContract(
  record: WorkoutPreferencesRecord,
): WorkoutPreferences {
  return {
    defaultRestSeconds: record.defaultRestSeconds,
    revision: record.revision,
  };
}

export function toExerciseContract(
  record: WorkoutExerciseRecord,
): WorkoutExercise {
  return {
    id: record.id,
    name: record.name,
    notes: record.notes,
    effortKind: record.effortKind,
    defaultSets: record.defaultSets,
    defaultReps: record.defaultReps,
    defaultHoldSeconds: record.defaultHoldSeconds,
    defaultLoad: record.defaultLoad,
    loadUnit: record.loadUnit,
    restSeconds: record.restSeconds,
    revision: record.revision,
  };
}

export function toRoutineContract(
  record: WorkoutRoutineRecord,
): WorkoutRoutine {
  return {
    id: record.id,
    name: record.name,
    daysPerWeek: record.daysPerWeek,
    revision: record.revision,
    groups: record.groups.map((group) => ({
      id: group.id,
      kind: group.kind,
      sortOrder: group.sortOrder,
      exercises: group.exercises.map((exercise) => ({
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
      })),
    })),
  };
}

export function toSessionContract(
  record: WorkoutSessionRecord,
  defaultRestSeconds: number,
): WorkoutSession {
  return {
    id: record.id,
    routineId: record.routineId,
    routineName: record.routineName,
    performedOn: record.performedOn,
    status: record.status,
    startedAt: record.startedAt,
    finalizedAt: record.finalizedAt,
    suggestionId: record.suggestionId,
    revision: record.revision,
    defaultRestSeconds,
    groups: record.groups.map((group) => ({
      id: group.id,
      kind: group.kind,
      sortOrder: group.sortOrder,
      source: group.source,
      exercises: group.exercises.map((exercise) => ({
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
        source: exercise.source,
      })),
    })),
    logs: record.logs.map((log) => ({
      id: log.id,
      groupId: log.groupId,
      exerciseId: log.exerciseId,
      setIndex: log.setIndex,
      setKind: log.setKind,
      reps: log.reps,
      holdSeconds: log.holdSeconds,
      load: log.load,
      loadUnit: log.loadUnit,
      note: log.note,
      loggedAt: log.loggedAt,
      voidedAt: log.voidedAt,
    })),
  };
}

export function toSuggestionContract(
  record: WorkoutSuggestionRecord,
  routine: WorkoutRoutineRecord,
  current: WorkoutSuggestion["current"],
): WorkoutSuggestion {
  return {
    id: record.id,
    routineId: record.routineId,
    routineName: routine.name,
    status: record.status,
    expiresAt: record.expiresAt,
    groups: record.suggestedExercises.map((group) => ({
      kind: group.kind,
      exercises: group.exercises.map((exercise) => ({ ...exercise })),
    })),
    current,
  };
}

export function toHistoryContract(record: WorkoutHistoryRecord) {
  return {
    id: record.id,
    kind: record.kind,
    at: record.at,
    summary: record.summary,
  };
}

export function toTodayContract(input: {
  date: string;
  sessions: WorkoutSessionRecord[];
  routines: Array<
    WorkoutRoutineRecord & { readonly completedThisWeek: number }
  >;
}): WorkoutToday {
  return {
    date: input.date,
    sessions: input.sessions.map((session) => ({
      id: session.id,
      routineId: session.routineId,
      routineName: session.routineName,
      status: session.status,
    })),
    routines: input.routines.map((routine) => ({
      id: routine.id,
      name: routine.name,
      daysPerWeek: routine.daysPerWeek,
      completedThisWeek: routine.completedThisWeek,
    })),
  };
}

export function toRecordContract(
  record: WorkoutPersonalRecord,
  exerciseName: string | null,
  previousValue: number | null = null,
): PersonalRecord {
  return {
    kind: record.kind,
    exerciseId: record.exerciseId,
    exerciseName,
    value: record.value,
    previousValue,
  };
}

export type { SessionRecap, WeeklyRecap };
