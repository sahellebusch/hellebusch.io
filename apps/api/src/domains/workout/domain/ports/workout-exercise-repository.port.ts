import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { WorkoutExerciseEntity } from "../entities/workout-exercise.entity";

export type WorkoutExerciseWhereUnique = WhereUnique<{
  id: string;
  nameKey: string;
}>;

export type WorkoutExerciseWhere = {
  readonly seat: number;
} & Where<{
  query: string;
}>;

export type FindOneWorkoutExerciseOptions = {
  where: WorkoutExerciseWhereUnique & { seat: number };
};

export type FindManyWorkoutExerciseOptions = {
  where: WorkoutExerciseWhere;
};

export abstract class WorkoutExerciseRepositoryPort {
  abstract findOne(
    options: FindOneWorkoutExerciseOptions,
  ): Promise<WorkoutExerciseEntity | null>;
  abstract findMany(
    options: FindManyWorkoutExerciseOptions,
  ): Promise<WorkoutExerciseEntity[]>;
  abstract save(
    entity: WorkoutExerciseEntity,
    expectedRevision: number,
  ): Promise<number>;
}
