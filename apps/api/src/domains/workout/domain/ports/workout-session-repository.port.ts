import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { WorkoutSessionAggregate } from "../aggregates/workout-session.aggregate";

export type WorkoutSessionWhereUnique = WhereUnique<{ id: string }>;

export type WorkoutSessionWhere = {
  readonly seat: number;
} & Where<{
  routineId: string;
  performedOn: string;
  status: string;
  from: string;
  to: string;
}>;

export type FindOneWorkoutSessionOptions = {
  where: WorkoutSessionWhereUnique & { seat: number };
};

export type FindManyWorkoutSessionOptions = {
  where: WorkoutSessionWhere;
};

export abstract class WorkoutSessionRepositoryPort {
  abstract findOne(
    options: FindOneWorkoutSessionOptions,
  ): Promise<WorkoutSessionAggregate | null>;
  abstract findMany(
    options: FindManyWorkoutSessionOptions,
  ): Promise<WorkoutSessionAggregate[]>;
  abstract save(
    aggregate: WorkoutSessionAggregate,
    expectedRevision: number,
  ): Promise<number>;
}
