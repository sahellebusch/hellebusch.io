import { z } from "zod";

export const domainEntityId = z.ulid();

export type RecipeIngredientRecord = {
  readonly quantity?: string;
  readonly unit?: string;
  readonly item: string;
  readonly note?: string;
};

export type RecipePhotoRecord = {
  readonly mediaType: "image/jpeg" | "image/png" | "image/webp";
  readonly data: string;
};

export type RecipeRecord = {
  readonly id: string;
  readonly title: string;
  readonly nameKey: string;
  readonly summary: string;
  readonly servings: number | null;
  readonly prepMinutes: number | null;
  readonly cookMinutes: number | null;
  readonly ingredients: readonly RecipeIngredientRecord[];
  readonly steps: readonly string[];
  readonly tags: readonly string[];
  readonly sourceUrl: string | null;
  readonly sourceTitle: string | null;
  readonly notes: string;
  readonly hasPhoto: boolean;
  readonly photo: RecipePhotoRecord | null;
  readonly createdBySeat: number;
  readonly revision: number;
};

export type RecipeDraftRecord = {
  readonly title: string;
  readonly summary?: string;
  readonly servings?: number;
  readonly prepMinutes?: number;
  readonly cookMinutes?: number;
  readonly ingredients: readonly RecipeIngredientRecord[];
  readonly steps: readonly string[];
  readonly tags?: readonly string[];
  readonly sourceUrl?: string;
  readonly sourceTitle?: string;
  readonly notes?: string;
};

export function nameKey(title: string): string {
  return title.trim().toLowerCase();
}

export function recipeSearchText(recipe: {
  title: string;
  summary?: string;
  ingredients: readonly RecipeIngredientRecord[];
  steps: readonly string[];
  tags?: readonly string[];
  notes?: string;
  sourceTitle?: string | null;
}): string {
  return [
    recipe.title,
    recipe.summary ?? "",
    recipe.notes ?? "",
    recipe.sourceTitle ?? "",
    ...(recipe.tags ?? []),
    ...recipe.ingredients.flatMap((ingredient) => [
      ingredient.quantity ?? "",
      ingredient.unit ?? "",
      ingredient.item,
      ingredient.note ?? "",
    ]),
    ...recipe.steps,
  ]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
