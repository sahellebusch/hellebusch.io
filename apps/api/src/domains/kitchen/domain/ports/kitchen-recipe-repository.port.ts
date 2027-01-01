import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { KitchenRecipeEntity } from "../entities/kitchen-recipe.entity";

export type KitchenRecipeWhereUnique = WhereUnique<{
  id: string;
  nameKey: string;
}>;

export type KitchenRecipeWhere = Where<{
  query: string;
}>;

export type FindOneKitchenRecipeOptions = {
  where: KitchenRecipeWhereUnique;
};

export type FindManyKitchenRecipeOptions = {
  where?: KitchenRecipeWhere;
  cursor?: string;
  limit?: number;
};

export type KitchenRecipePage = {
  items: KitchenRecipeEntity[];
  nextCursor?: string;
};

export abstract class KitchenRecipeRepositoryPort {
  abstract findOne(
    options: FindOneKitchenRecipeOptions,
  ): Promise<KitchenRecipeEntity | null>;
  abstract findMany(
    options: FindManyKitchenRecipeOptions,
  ): Promise<KitchenRecipePage>;
  abstract search(
    query: string,
    limit?: number,
  ): Promise<KitchenRecipeEntity[]>;
  abstract save(
    entity: KitchenRecipeEntity,
    expectedRevision: number,
  ): Promise<number>;
}
