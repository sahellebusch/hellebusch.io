import type {
  DeleteOptions,
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { WorkoutExerciseEntity } from "../entities/workout-exercise.entity";
import type { WorkoutRoutineEntity } from "../entities/workout-routine.entity";
import type { WorkoutSessionEntity } from "../entities/workout-session.entity";
import type {
  WorkoutActivityRecord,
  WorkoutExerciseRecord,
  WorkoutHistoryPage,
  WorkoutHistoryRecord,
  WorkoutPersonalRecord,
  WorkoutPreferencesRecord,
  WorkoutRoutineRecord,
  WorkoutSessionRecord,
  WorkoutSetLogRecord,
  WorkoutSuggestionRecord,
} from "../types/workout.types";

export type WorkoutCollection =
  | "preferences"
  | "exercise"
  | "routine"
  | "session"
  | "suggestion"
  | "setLog"
  | "activity"
  | "record"
  | "history"
  | "activityName";

export type WorkoutFindOneWhere =
  | { preferences: { collection: "preferences"; seat: number } }
  | { exercise: { collection: "exercise"; seat: number; id: string } }
  | { exerciseName: { collection: "exercise"; seat: number; nameKey: string } }
  | { routine: { collection: "routine"; seat: number; id: string } }
  | { routineName: { collection: "routine"; seat: number; nameKey: string } }
  | { session: { collection: "session"; seat: number; id: string } }
  | { suggestion: { collection: "suggestion"; seat: number; id: string } }
  | { setLog: { collection: "setLog"; seat: number; id: string } };

export type WorkoutFindManyWhere = {
  readonly collection: WorkoutCollection;
  readonly seat: number;
} & Where<{
  query: string;
  routineId: string;
  performedOn: string;
  status: string;
  from: string;
  to: string;
  cursor: string;
  limit: number;
  kind: string;
  exerciseId: string;
  sessionId: string;
}>;

export type FindOneWorkoutOptions = { where: WorkoutFindOneWhere };
export type FindManyWorkoutOptions = { where: WorkoutFindManyWhere };

export type WorkoutLoaded =
  | WorkoutPreferencesRecord
  | WorkoutExerciseRecord
  | WorkoutRoutineRecord
  | WorkoutSessionRecord
  | WorkoutSuggestionRecord
  | WorkoutSetLogRecord;

export type WorkoutListed =
  | WorkoutExerciseRecord[]
  | WorkoutRoutineRecord[]
  | WorkoutSessionRecord[]
  | WorkoutActivityRecord[]
  | WorkoutPersonalRecord[]
  | WorkoutHistoryPage
  | string[];

export type WorkoutSaveCommand =
  | {
      kind: "preferences";
      record: WorkoutPreferencesRecord;
      expectedRevision: number;
    }
  | {
      kind: "exercise";
      entity: WorkoutExerciseEntity;
      isNew: boolean;
      expectedRevision: number;
      history: WorkoutHistoryRecord;
    }
  | {
      kind: "routine";
      entity: WorkoutRoutineEntity;
      isNew: boolean;
      expectedRevision: number;
      newExercises: readonly WorkoutExerciseEntity[];
      history: WorkoutHistoryRecord;
    }
  | {
      kind: "suggestion";
      record: WorkoutSuggestionRecord;
      history?: WorkoutHistoryRecord;
    }
  | {
      kind: "session";
      entity: WorkoutSessionEntity;
      isNew: boolean;
      expectedRevision: number;
      newExercises?: readonly WorkoutExerciseEntity[];
      history?: WorkoutHistoryRecord;
    }
  | {
      kind: "setLog";
      record: WorkoutSetLogRecord;
      history: WorkoutHistoryRecord;
    }
  | {
      kind: "reclassifySet";
      seat: number;
      id: string;
      setKind: WorkoutSetLogRecord["setKind"];
      history: WorkoutHistoryRecord;
    }
  | {
      kind: "suggestionStatus";
      seat: number;
      id: string;
      status: WorkoutSuggestionRecord["status"];
      sessionId?: string | null;
    }
  | {
      kind: "activity";
      record: WorkoutActivityRecord;
      history: WorkoutHistoryRecord;
    }
  | {
      kind: "record";
      record: WorkoutPersonalRecord;
      history: WorkoutHistoryRecord;
    }
  | { kind: "history"; record: WorkoutHistoryRecord };

export type DeleteWorkoutOptions = DeleteOptions<
  WhereUnique<{ sessionId: string }>
>;

export abstract class WorkoutRepositoryPort {
  abstract findOne(
    options: FindOneWorkoutOptions,
  ): Promise<WorkoutLoaded | null>;
  abstract findMany(options: FindManyWorkoutOptions): Promise<WorkoutListed>;
  abstract save(command: WorkoutSaveCommand): Promise<void>;
  abstract delete(options: DeleteWorkoutOptions): Promise<void>;
}
