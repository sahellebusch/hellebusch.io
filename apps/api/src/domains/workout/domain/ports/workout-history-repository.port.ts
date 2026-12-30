import type { Where } from "../../../../shared/ddd/repository-query.types";
import type { WorkoutHistoryEntity } from "../entities/workout-history.entity";

export type WorkoutHistoryWhere = {
  readonly seat: number;
} & Where<{
  cursor: string;
  limit: number;
}>;

export type FindManyWorkoutHistoryOptions = {
  where: WorkoutHistoryWhere;
};

export type WorkoutHistoryList = {
  readonly items: readonly WorkoutHistoryEntity[];
  readonly nextCursor?: string;
};

export abstract class WorkoutHistoryRepositoryPort {
  abstract findMany(
    options: FindManyWorkoutHistoryOptions,
  ): Promise<WorkoutHistoryList>;
  abstract save(entity: WorkoutHistoryEntity): Promise<void>;
}
