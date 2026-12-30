import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { WorkoutSuggestionEntity } from "../entities/workout-suggestion.entity";

export type WorkoutSuggestionWhereUnique = WhereUnique<{ id: string }>;

export type FindOneWorkoutSuggestionOptions = {
  where: WorkoutSuggestionWhereUnique & { seat: number };
};

export abstract class WorkoutSuggestionRepositoryPort {
  abstract findOne(
    options: FindOneWorkoutSuggestionOptions,
  ): Promise<WorkoutSuggestionEntity | null>;
  abstract save(entity: WorkoutSuggestionEntity): Promise<void>;
}
