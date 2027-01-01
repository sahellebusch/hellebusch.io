import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { ChoreEntity } from "../entities/chore.entity";

export type ChoreWhereUnique = WhereUnique<{ id: string }>;
export type ChoreWhere = Where<{ archived: boolean }>;

export type FindOneChoreOptions = { where: ChoreWhereUnique };
export type FindManyChoreOptions = { where?: ChoreWhere };

export abstract class ChoreRepositoryPort {
  abstract findOne(options: FindOneChoreOptions): Promise<ChoreEntity | null>;
  abstract findMany(options: FindManyChoreOptions): Promise<ChoreEntity[]>;
  abstract save(entity: ChoreEntity, expectedRevision: number): Promise<number>;
}
