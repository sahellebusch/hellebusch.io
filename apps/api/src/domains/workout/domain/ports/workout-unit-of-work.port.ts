import type { WorkoutActivityRepositoryPort } from "./workout-activity-repository.port";
import type { WorkoutExerciseRepositoryPort } from "./workout-exercise-repository.port";
import type { WorkoutHistoryRepositoryPort } from "./workout-history-repository.port";
import type { WorkoutPersonalRecordRepositoryPort } from "./workout-personal-record-repository.port";
import type { WorkoutPreferencesRepositoryPort } from "./workout-preferences-repository.port";
import type { WorkoutRoutineRepositoryPort } from "./workout-routine-repository.port";
import type { WorkoutSessionRepositoryPort } from "./workout-session-repository.port";
import type { WorkoutSuggestionRepositoryPort } from "./workout-suggestion-repository.port";

export type WorkoutRepositories = {
  readonly preferences: WorkoutPreferencesRepositoryPort;
  readonly exercises: WorkoutExerciseRepositoryPort;
  readonly routines: WorkoutRoutineRepositoryPort;
  readonly sessions: WorkoutSessionRepositoryPort;
  readonly suggestions: WorkoutSuggestionRepositoryPort;
  readonly activities: WorkoutActivityRepositoryPort;
  readonly records: WorkoutPersonalRecordRepositoryPort;
  readonly history: WorkoutHistoryRepositoryPort;
};

export abstract class WorkoutUnitOfWorkPort {
  abstract run<T>(work: (repos: WorkoutRepositories) => Promise<T>): Promise<T>;
}
