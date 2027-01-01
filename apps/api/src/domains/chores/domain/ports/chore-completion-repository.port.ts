import type {
  DeleteOptions,
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { ChoreCompletionEntity } from "../entities/chore-completion.entity";

export type ChoreCompletionWhereUnique = WhereUnique<{ id: string }>;
export type ChoreCompletionWhere = Where<{ choreId: string }>;
export type ChoreCompletionDeleteWhere = WhereUnique<{ id: string }>;

export type FindOneChoreCompletionOptions = {
  where: ChoreCompletionWhereUnique;
};
export type FindManyChoreCompletionOptions = {
  where?: ChoreCompletionWhere;
};
export type DeleteChoreCompletionOptions =
  DeleteOptions<ChoreCompletionDeleteWhere>;

export abstract class ChoreCompletionRepositoryPort {
  abstract findOne(
    options: FindOneChoreCompletionOptions,
  ): Promise<ChoreCompletionEntity | null>;
  abstract findMany(
    options: FindManyChoreCompletionOptions,
  ): Promise<ChoreCompletionEntity[]>;
  abstract save(entity: ChoreCompletionEntity): Promise<void>;
  abstract delete(options: DeleteChoreCompletionOptions): Promise<void>;
}
