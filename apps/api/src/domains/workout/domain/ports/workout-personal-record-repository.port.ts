import type { Where } from "../../../../shared/ddd/repository-query.types";
import type { WorkoutPersonalRecordEntity } from "../entities/workout-personal-record.entity";

export type WorkoutPersonalRecordWhere = {
  readonly seat: number;
} & Where<{
  kind: string;
  exerciseId: string;
  sessionId: string;
}>;

export type FindManyWorkoutPersonalRecordOptions = {
  where: WorkoutPersonalRecordWhere;
};

export abstract class WorkoutPersonalRecordRepositoryPort {
  abstract findMany(
    options: FindManyWorkoutPersonalRecordOptions,
  ): Promise<WorkoutPersonalRecordEntity[]>;
  abstract save(entity: WorkoutPersonalRecordEntity): Promise<void>;
}
