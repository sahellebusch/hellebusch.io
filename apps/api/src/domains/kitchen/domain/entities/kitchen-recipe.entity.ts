import { z } from "zod";
import { KitchenRuleViolationError } from "../errors/kitchen.error";
import {
  nameKey,
  type RecipeIngredientRecord,
  type RecipePhotoRecord,
  type RecipeRecord,
} from "../types/kitchen.types";

const ingredientSchema = z.strictObject({
  quantity: z.string().trim().max(40).optional(),
  unit: z.string().trim().max(24).optional(),
  item: z.string().trim().min(1).max(80),
  note: z.string().trim().max(80).optional(),
});

const photoSchema = z.strictObject({
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().min(1).max(2_000_000),
});

const recipeSchema = z
  .strictObject({
    id: z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/),
    title: z.string().trim().min(1).max(80),
    summary: z.string().trim().max(400),
    servings: z.number().int().min(1).max(48).nullable(),
    prepMinutes: z.number().int().min(0).max(1440).nullable(),
    cookMinutes: z.number().int().min(0).max(1440).nullable(),
    ingredients: z.array(ingredientSchema).min(1).max(40),
    steps: z.array(z.string().trim().min(1).max(500)).min(1).max(40),
    tags: z.array(z.string().trim().min(1).max(32)).max(12),
    sourceUrl: z.url().max(2048).nullable(),
    sourceTitle: z.string().trim().min(1).max(200).nullable(),
    notes: z.string().trim().max(1000),
    hasPhoto: z.boolean(),
    photo: photoSchema.nullable(),
    createdBySeat: z.number().int().min(1).max(2),
  })
  .refine((recipe) => recipe.hasPhoto || recipe.photo === null, {
    message: "A recipe without a photo cannot include photo data.",
  })
  .refine((recipe) => !recipe.photo || recipe.hasPhoto, {
    message: "A recipe photo must be marked as present.",
  });

export class KitchenRecipeEntity {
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

  private constructor(props: {
    revision: number;
    recipe: z.infer<typeof recipeSchema>;
  }) {
    this.id = props.recipe.id;
    this.title = props.recipe.title;
    this.nameKey = nameKey(props.recipe.title);
    this.summary = props.recipe.summary;
    this.servings = props.recipe.servings;
    this.prepMinutes = props.recipe.prepMinutes;
    this.cookMinutes = props.recipe.cookMinutes;
    this.ingredients = structuredClone(props.recipe.ingredients);
    this.steps = [...props.recipe.steps];
    this.tags = [...props.recipe.tags];
    this.sourceUrl = props.recipe.sourceUrl;
    this.sourceTitle = props.recipe.sourceTitle;
    this.notes = props.recipe.notes;
    this.hasPhoto = props.recipe.hasPhoto;
    this.photo = props.recipe.photo ? { ...props.recipe.photo } : null;
    this.createdBySeat = props.recipe.createdBySeat;
    this.revision = props.revision;
  }

  static create(props: {
    revision: number;
    recipe: unknown;
  }): KitchenRecipeEntity {
    if (!Number.isInteger(props.revision) || props.revision < 0) {
      throw new KitchenRuleViolationError("Invalid recipe revision.");
    }
    const parsed = recipeSchema.safeParse(props.recipe);
    if (!parsed.success) {
      throw new KitchenRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid recipe.",
      );
    }
    return new KitchenRecipeEntity({
      revision: props.revision,
      recipe: parsed.data,
    });
  }

  snapshot(): RecipeRecord {
    return {
      id: this.id,
      title: this.title,
      nameKey: this.nameKey,
      summary: this.summary,
      servings: this.servings,
      prepMinutes: this.prepMinutes,
      cookMinutes: this.cookMinutes,
      ingredients: structuredClone(this.ingredients),
      steps: [...this.steps],
      tags: [...this.tags],
      sourceUrl: this.sourceUrl,
      sourceTitle: this.sourceTitle,
      notes: this.notes,
      hasPhoto: this.hasPhoto,
      photo: this.photo ? { ...this.photo } : null,
      createdBySeat: this.createdBySeat,
      revision: this.revision,
    };
  }
}
