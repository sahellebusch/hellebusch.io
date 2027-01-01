import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, sql, type InferSelectModel } from "drizzle-orm";
import { kitchenRecipes } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { KitchenRecipeEntity } from "../../domain/entities/kitchen-recipe.entity";
import { StaleKitchenRevisionError } from "../../domain/errors/kitchen.error";
import {
  type FindManyKitchenRecipeOptions,
  type FindOneKitchenRecipeOptions,
  type KitchenRecipePage,
  KitchenRecipeRepositoryPort,
} from "../../domain/ports/kitchen-recipe-repository.port";
import {
  recipeSearchText,
  type RecipeIngredientRecord,
  type RecipePhotoRecord,
} from "../../domain/types/kitchen.types";

type RecipeRow = InferSelectModel<typeof kitchenRecipes>;

const recipeListColumns = {
  id: kitchenRecipes.id,
  title: kitchenRecipes.title,
  nameKey: kitchenRecipes.nameKey,
  summary: kitchenRecipes.summary,
  servings: kitchenRecipes.servings,
  prepMinutes: kitchenRecipes.prepMinutes,
  cookMinutes: kitchenRecipes.cookMinutes,
  ingredients: kitchenRecipes.ingredients,
  steps: kitchenRecipes.steps,
  tags: kitchenRecipes.tags,
  sourceUrl: kitchenRecipes.sourceUrl,
  sourceTitle: kitchenRecipes.sourceTitle,
  notes: kitchenRecipes.notes,
  photoMediaType: kitchenRecipes.photoMediaType,
  createdBySeat: kitchenRecipes.createdBySeat,
  revision: kitchenRecipes.revision,
  seq: kitchenRecipes.seq,
};

type RecipeListRow = {
  [Key in keyof typeof recipeListColumns]: RecipeRow[Key];
};

@Injectable()
export class DrizzleKitchenRecipeAdapter extends KitchenRecipeRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOneKitchenRecipeOptions): Promise<KitchenRecipeEntity | null> {
    const [row] = await this.database.db
      .select()
      .from(kitchenRecipes)
      .where(
        where.id
          ? eq(kitchenRecipes.id, where.id)
          : eq(kitchenRecipes.nameKey, where.nameKey ?? ""),
      )
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  async findMany({
    where,
    cursor,
    limit: requestedLimit,
  }: FindManyKitchenRecipeOptions): Promise<KitchenRecipePage> {
    const limit = requestedLimit ?? 40;
    const query = where?.query?.trim();
    const conditions = [];
    if (query) {
      conditions.push(
        sql`${kitchenRecipes.searchText} ILIKE ${`%${query}%`} OR ${kitchenRecipes.title} ILIKE ${`%${query}%`}`,
      );
    }
    if (cursor) {
      const seq = Number(cursor);
      if (Number.isInteger(seq) && seq > 0) {
        conditions.push(sql`${kitchenRecipes.seq} < ${seq}`);
      }
    }
    const rows = await this.database.db
      .select(recipeListColumns)
      .from(kitchenRecipes)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(kitchenRecipes.seq))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows.at(-1);
    return {
      items: pageRows.map((row) => this.toListDomain(row)),
      ...(hasMore && last ? { nextCursor: String(last.seq) } : {}),
    };
  }

  async search(query: string, limit = 8): Promise<KitchenRecipeEntity[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const rows = await this.database.db
      .select(recipeListColumns)
      .from(kitchenRecipes)
      .where(
        sql`to_tsvector('english', coalesce(${kitchenRecipes.title}, '') || ' ' || coalesce(${kitchenRecipes.summary}, '') || ' ' || coalesce(${kitchenRecipes.searchText}, '') || ' ' || coalesce(${kitchenRecipes.notes}, '')) @@ websearch_to_tsquery('english', ${trimmed})
          OR ${kitchenRecipes.searchText} ILIKE ${`%${trimmed}%`}
          OR ${kitchenRecipes.title} ILIKE ${`%${trimmed}%`}`,
      )
      .orderBy(
        sql`ts_rank(to_tsvector('english', coalesce(${kitchenRecipes.title}, '') || ' ' || coalesce(${kitchenRecipes.summary}, '') || ' ' || coalesce(${kitchenRecipes.searchText}, '') || ' ' || coalesce(${kitchenRecipes.notes}, '')), websearch_to_tsquery('english', ${trimmed})) DESC`,
        asc(kitchenRecipes.title),
      )
      .limit(limit);
    return rows.map((row) => this.toListDomain(row));
  }

  async save(
    entity: KitchenRecipeEntity,
    expectedRevision: number,
  ): Promise<number> {
    const record = this.toRecord(entity);
    if (expectedRevision === 0) {
      const inserted = await this.database.db
        .insert(kitchenRecipes)
        .values({ ...record, revision: 1 })
        .onConflictDoNothing()
        .returning({ revision: kitchenRecipes.revision });
      if (inserted.length === 0) {
        throw new StaleKitchenRevisionError();
      }
      return 1;
    }
    const updated = await this.database.db
      .update(kitchenRecipes)
      .set({
        ...record,
        revision: sql`${kitchenRecipes.revision} + 1`,
      })
      .where(
        and(
          eq(kitchenRecipes.id, entity.id),
          eq(kitchenRecipes.revision, expectedRevision),
        ),
      )
      .returning({ revision: kitchenRecipes.revision });
    if (updated.length === 0) {
      throw new StaleKitchenRevisionError();
    }
    return updated[0]!.revision;
  }

  private toDomain(row: RecipeRow): KitchenRecipeEntity {
    const photo = recipePhoto(row.photoMediaType, row.photoData);
    return KitchenRecipeEntity.create({
      revision: row.revision,
      recipe: {
        ...recipeFields(row),
        hasPhoto: Boolean(photo),
        photo,
      },
    });
  }

  private toListDomain(row: RecipeListRow): KitchenRecipeEntity {
    return KitchenRecipeEntity.create({
      revision: row.revision,
      recipe: {
        ...recipeFields(row),
        hasPhoto: Boolean(row.photoMediaType),
        photo: null,
      },
    });
  }

  private toRecord(entity: KitchenRecipeEntity) {
    const snapshot = entity.snapshot();
    return {
      id: snapshot.id,
      title: snapshot.title,
      nameKey: snapshot.nameKey,
      summary: snapshot.summary,
      servings: snapshot.servings,
      prepMinutes: snapshot.prepMinutes,
      cookMinutes: snapshot.cookMinutes,
      ingredients: [...snapshot.ingredients],
      steps: [...snapshot.steps],
      tags: [...snapshot.tags],
      sourceUrl: snapshot.sourceUrl,
      sourceTitle: snapshot.sourceTitle,
      notes: snapshot.notes,
      photoMediaType: snapshot.photo?.mediaType ?? null,
      photoData: snapshot.photo?.data ?? null,
      searchText: recipeSearchText(snapshot),
      createdBySeat: snapshot.createdBySeat,
    };
  }
}

function recipeFields(row: RecipeListRow) {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    servings: row.servings,
    prepMinutes: row.prepMinutes,
    cookMinutes: row.cookMinutes,
    ingredients: row.ingredients as RecipeIngredientRecord[],
    steps: row.steps,
    tags: row.tags,
    sourceUrl: row.sourceUrl,
    sourceTitle: row.sourceTitle,
    notes: row.notes,
    createdBySeat: row.createdBySeat,
  };
}

function recipePhoto(
  mediaType: string | null,
  data: string | null,
): RecipePhotoRecord | null {
  if (
    (mediaType === "image/jpeg" ||
      mediaType === "image/png" ||
      mediaType === "image/webp") &&
    data
  ) {
    return { mediaType, data };
  }
  return null;
}
