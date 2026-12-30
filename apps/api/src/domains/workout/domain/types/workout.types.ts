import { z } from "zod";
import { WorkoutRuleViolationError } from "../errors/workout.error";

export const domainEntityId = z.ulid();

export const domainWorkoutName = z.string().trim().min(1).max(80);

export const domainWeekdays = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
export type DomainWeekday = (typeof domainWeekdays)[number];

export const domainLoadUnits = ["lb", "kg"] as const;
export type DomainLoadUnit = (typeof domainLoadUnits)[number];

export const domainGroupKinds = ["straight", "superset"] as const;
export type DomainGroupKind = (typeof domainGroupKinds)[number];

export const domainSetKinds = ["warmup", "working"] as const;
export type DomainSetKind = (typeof domainSetKinds)[number];

export const domainEffortKinds = ["reps", "hold"] as const;
export type DomainEffortKind = (typeof domainEffortKinds)[number];

export const domainSessionStatuses = ["in_progress", "done"] as const;
export type DomainSessionStatus = (typeof domainSessionStatuses)[number];

export const domainSources = ["routine", "suggestion", "user"] as const;
export type DomainSource = (typeof domainSources)[number];

export const domainHistoryKinds = [
  "exercise",
  "routine",
  "suggestion",
  "session",
  "set",
  "activity",
  "record",
  "corrected",
  "voided",
] as const;
export type DomainHistoryKind = (typeof domainHistoryKinds)[number];

export const DEFAULT_REST_SECONDS = 90;

export function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

export function assertWorkoutSeat(seat: number): void {
  if (seat !== 1 && seat !== 2) {
    throw new WorkoutRuleViolationError("Unknown household member.");
  }
}

export function assertWorkoutRevision(revision: number): void {
  if (!Number.isInteger(revision) || revision < 0) {
    throw new WorkoutRuleViolationError("Invalid workout revision.");
  }
}

export interface WorkoutPreferencesRecord {
  readonly seat: number;
  readonly defaultRestSeconds: number;
  readonly revision: number;
}

export interface WorkoutExerciseRecord {
  readonly id: string;
  readonly seat: number;
  readonly name: string;
  readonly nameKey: string;
  readonly notes: string;
  readonly effortKind: DomainEffortKind;
  readonly defaultSets: number | null;
  readonly defaultReps: number | null;
  readonly defaultHoldSeconds: number | null;
  readonly defaultLoad: number | null;
  readonly loadUnit: DomainLoadUnit | null;
  readonly restSeconds: number | null;
  readonly revision: number;
}

export interface WorkoutRoutineExerciseRecord {
  readonly id: string;
  readonly seat: number;
  readonly routineId: string;
  readonly groupId: string;
  readonly exerciseId: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly plannedWarmupSets: number;
  readonly plannedSets: number;
  readonly plannedReps: number | null;
  readonly plannedHoldSeconds: number | null;
  readonly plannedLoad: number | null;
  readonly loadUnit: DomainLoadUnit;
  readonly restSeconds: number | null;
  readonly effortKind: DomainEffortKind;
  readonly untilFailure: boolean;
  readonly revision: number;
}

export interface WorkoutRoutineGroupRecord {
  readonly id: string;
  readonly seat: number;
  readonly routineId: string;
  readonly sortOrder: number;
  readonly kind: DomainGroupKind;
  readonly revision: number;
  readonly exercises: readonly WorkoutRoutineExerciseRecord[];
}

export interface WorkoutRoutineRecord {
  readonly id: string;
  readonly seat: number;
  readonly name: string;
  readonly nameKey: string;
  readonly daysPerWeek: number;
  readonly revision: number;
  readonly groups: readonly WorkoutRoutineGroupRecord[];
}

export interface WorkoutSetLogRecord {
  readonly id: string;
  readonly seat: number;
  readonly sessionId: string;
  readonly groupId: string;
  readonly exerciseId: string;
  readonly setIndex: number;
  readonly setKind: DomainSetKind;
  readonly reps: number | null;
  readonly holdSeconds: number | null;
  readonly load: number;
  readonly loadUnit: DomainLoadUnit;
  readonly note: string;
  readonly loggedAt: string;
  readonly correctsLogId: string | null;
  readonly voidedAt: string | null;
}

export interface WorkoutSessionExerciseRecord {
  readonly id: string;
  readonly seat: number;
  readonly sessionId: string;
  readonly groupId: string;
  readonly exerciseId: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly plannedWarmupSets: number;
  readonly plannedSets: number;
  readonly plannedReps: number | null;
  readonly plannedHoldSeconds: number | null;
  readonly plannedLoad: number | null;
  readonly loadUnit: DomainLoadUnit;
  readonly restSeconds: number | null;
  readonly effortKind: DomainEffortKind;
  readonly untilFailure: boolean;
  readonly source: DomainSource;
  readonly revision: number;
}

export interface WorkoutSessionGroupRecord {
  readonly id: string;
  readonly seat: number;
  readonly sessionId: string;
  readonly sortOrder: number;
  readonly kind: DomainGroupKind;
  readonly source: DomainSource;
  readonly revision: number;
  readonly exercises: readonly WorkoutSessionExerciseRecord[];
}

export interface WorkoutSessionRecord {
  readonly id: string;
  readonly seat: number;
  readonly routineId: string;
  readonly routineName: string;
  readonly performedOn: string;
  readonly status: DomainSessionStatus;
  readonly startedAt: string | null;
  readonly finalizedAt: string | null;
  readonly suggestionId: string | null;
  readonly revision: number;
  readonly groups: readonly WorkoutSessionGroupRecord[];
  readonly logs: readonly WorkoutSetLogRecord[];
}

export interface SuggestedExerciseRecord {
  readonly exerciseId: string;
  readonly name: string;
  readonly plannedWarmupSets: number;
  readonly plannedSets: number;
  readonly plannedReps: number | null;
  readonly plannedHoldSeconds: number | null;
  readonly plannedLoad: number;
  readonly loadUnit: DomainLoadUnit;
  readonly effortKind: DomainEffortKind;
  readonly untilFailure: boolean;
  readonly rationale: string;
}

export interface SuggestedGroupRecord {
  readonly kind: DomainGroupKind;
  readonly exercises: readonly SuggestedExerciseRecord[];
}

export interface WorkoutSuggestionRecord {
  readonly id: string;
  readonly seat: number;
  readonly routineId: string;
  readonly sessionId: string | null;
  readonly historySummary: unknown;
  readonly suggestedExercises: readonly SuggestedGroupRecord[];
  readonly status: "pending" | "accepted" | "discarded" | "failed";
  readonly createdAt: string;
  readonly expiresAt: string;
}

export interface WorkoutActivityRecord {
  readonly id: string;
  readonly seat: number;
  readonly name: string;
  readonly nameKey: string;
  readonly performedOn: string;
  readonly durationSeconds: number | null;
  readonly metrics: { distance?: number; rounds?: number } | null;
  readonly note: string | null;
  readonly createdAt: string;
}

export interface WorkoutPersonalRecord {
  readonly id: string;
  readonly seat: number;
  readonly kind: "exercise_volume" | "session_volume";
  readonly exerciseId: string | null;
  readonly sessionId: string;
  readonly value: number;
  readonly achievedAt: string;
}

export interface WorkoutHistoryRecord {
  readonly id: string;
  readonly seat: number;
  readonly kind: DomainHistoryKind;
  readonly at: string;
  readonly summary: string;
  readonly exerciseId: string | null;
  readonly routineId: string | null;
  readonly sessionId: string | null;
  readonly activityId: string | null;
}

export interface WorkoutHistoryPage {
  readonly items: readonly WorkoutHistoryRecord[];
  readonly nextCursor?: string;
}

export interface PlannedExerciseInput {
  readonly exerciseId?: string;
  readonly name: string;
  readonly plannedWarmupSets: number;
  readonly plannedSets: number;
  readonly plannedReps?: number | null;
  readonly plannedHoldSeconds?: number | null;
  readonly plannedLoad?: number | null;
  readonly loadUnit?: DomainLoadUnit;
  readonly restSeconds?: number | null;
  readonly effortKind?: DomainEffortKind;
  readonly untilFailure?: boolean;
}

export interface PlannedGroupInput {
  readonly kind: DomainGroupKind;
  readonly exercises: readonly PlannedExerciseInput[];
}

export interface OverloadHistoryExercise {
  readonly exerciseId: string;
  readonly name: string;
  readonly lastWorkingSets: readonly {
    readonly reps: number | null;
    readonly holdSeconds: number | null;
    readonly load: number;
    readonly loadUnit: DomainLoadUnit;
  }[];
  readonly lastVolume: number;
}

export interface SuggestionModelInput {
  readonly routineName: string;
  readonly current: readonly SuggestedGroupRecord[];
  readonly history: readonly OverloadHistoryExercise[];
}

export interface SuggestionModelOutput {
  readonly groups: readonly SuggestedGroupRecord[];
}
