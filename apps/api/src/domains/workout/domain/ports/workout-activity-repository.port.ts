import type { Where } from "../../../../shared/ddd/repository-query.types";
import type { WorkoutActivityEntity } from "../entities/workout-activity.entity";

export type WorkoutActivityWhere = {
  readonly seat: number;
} & Where<{
  from: string;
  to: string;
}>;

export type FindManyWorkoutActivityOptions = {
  where: WorkoutActivityWhere;
};

export abstract class WorkoutActivityRepositoryPort {
  abstract findMany(
    options: FindManyWorkoutActivityOptions,
  ): Promise<WorkoutActivityEntity[]>;
  abstract save(entity: WorkoutActivityEntity): Promise<void>;
}
