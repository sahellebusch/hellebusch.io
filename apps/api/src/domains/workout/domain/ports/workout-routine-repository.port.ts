import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { WorkoutRoutineAggregate } from "../aggregates/workout-routine.aggregate";

export type WorkoutRoutineWhereUnique = WhereUnique<{
  id: string;
  nameKey: string;
}>;

export type WorkoutRoutineWhere = {
  readonly seat: number;
};

export type FindOneWorkoutRoutineOptions = {
  where: WorkoutRoutineWhereUnique & { seat: number };
};

export type FindManyWorkoutRoutineOptions = {
  where: WorkoutRoutineWhere;
};

export abstract class WorkoutRoutineRepositoryPort {
  abstract findOne(
    options: FindOneWorkoutRoutineOptions,
  ): Promise<WorkoutRoutineAggregate | null>;
  abstract findMany(
    options: FindManyWorkoutRoutineOptions,
  ): Promise<WorkoutRoutineAggregate[]>;
  abstract save(
    aggregate: WorkoutRoutineAggregate,
    expectedRevision: number,
  ): Promise<number>;
}
