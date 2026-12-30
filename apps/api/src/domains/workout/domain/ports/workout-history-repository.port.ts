import type { Where } from "../../../../shared/ddd/repository-query.types";
import type { WorkoutHistoryEntity } from "../entities/workout-history.entity";
import type { WorkoutHistoryPage } from "../types/workout.types";

export type WorkoutHistoryWhere = {
  readonly seat: number;
} & Where<{
  cursor: string;
  limit: number;
}>;

export type FindManyWorkoutHistoryOptions = {
  where: WorkoutHistoryWhere;
};

export abstract class WorkoutHistoryRepositoryPort {
  abstract findMany(
    options: FindManyWorkoutHistoryOptions,
  ): Promise<WorkoutHistoryPage>;
  abstract save(entity: WorkoutHistoryEntity): Promise<void>;
}
