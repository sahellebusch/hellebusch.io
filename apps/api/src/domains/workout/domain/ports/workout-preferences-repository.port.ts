import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { WorkoutPreferencesEntity } from "../entities/workout-preferences.entity";

export type WorkoutPreferencesWhereUnique = WhereUnique<{ seat: number }>;

export type FindOneWorkoutPreferencesOptions = {
  where: WorkoutPreferencesWhereUnique;
};

export abstract class WorkoutPreferencesRepositoryPort {
  abstract findOne(
    options: FindOneWorkoutPreferencesOptions,
  ): Promise<WorkoutPreferencesEntity>;
  abstract save(
    entity: WorkoutPreferencesEntity,
    expectedRevision: number,
  ): Promise<number>;
}
