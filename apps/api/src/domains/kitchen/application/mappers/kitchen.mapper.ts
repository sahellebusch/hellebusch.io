import type {
  ChatImage,
  Recipe,
  RecipeCard,
  RecipeSummary,
} from "@house/contract";
import type {
  RecipeDraftRecord,
  RecipePhotoRecord,
  RecipeRecord,
} from "../../domain/types/kitchen.types";

export function toRecipeContract(
  record: RecipeRecord,
  options: { includePhoto?: boolean } = {},
): Recipe {
  return {
    id: record.id,
    title: record.title,
    ...(record.summary ? { summary: record.summary } : {}),
    ...(record.servings ? { servings: record.servings } : {}),
    ...(record.prepMinutes !== null ? { prepMinutes: record.prepMinutes } : {}),
    ...(record.cookMinutes !== null ? { cookMinutes: record.cookMinutes } : {}),
    ingredients: record.ingredients.map((ingredient) => ({ ...ingredient })),
    steps: [...record.steps],
    ...(record.tags.length ? { tags: [...record.tags] } : {}),
    ...(record.sourceUrl ? { sourceUrl: record.sourceUrl } : {}),
    ...(record.sourceTitle ? { sourceTitle: record.sourceTitle } : {}),
    ...(record.notes ? { notes: record.notes } : {}),
    revision: record.revision,
    hasPhoto: record.hasPhoto,
    ...(options.includePhoto && record.photo
      ? { photo: toChatImage(record.photo) }
      : {}),
  };
}

export function toRecipeSummaryContract(record: RecipeRecord): RecipeSummary {
  return {
    id: record.id,
    title: record.title,
    ...(record.summary ? { summary: record.summary } : {}),
    ...(record.servings ? { servings: record.servings } : {}),
    ...(record.prepMinutes !== null ? { prepMinutes: record.prepMinutes } : {}),
    ...(record.cookMinutes !== null ? { cookMinutes: record.cookMinutes } : {}),
    tags: [...record.tags],
    hasPhoto: record.hasPhoto,
    ingredientCount: record.ingredients.length,
    stepCount: record.steps.length,
  };
}

export function toRecipeCardContract(
  draft: RecipeDraftRecord | RecipeRecord,
  options: { includePhoto?: boolean } = {},
): RecipeCard {
  const photo =
    options.includePhoto && "photo" in draft ? draft.photo : undefined;
  return {
    ...("id" in draft ? { id: draft.id, revision: draft.revision } : {}),
    title: draft.title,
    ...(draft.summary ? { summary: draft.summary } : {}),
    ...(draft.servings ? { servings: draft.servings } : {}),
    ...(draft.prepMinutes !== undefined && draft.prepMinutes !== null
      ? { prepMinutes: draft.prepMinutes }
      : {}),
    ...(draft.cookMinutes !== undefined && draft.cookMinutes !== null
      ? { cookMinutes: draft.cookMinutes }
      : {}),
    ingredients: draft.ingredients.map((ingredient) => ({ ...ingredient })),
    steps: [...draft.steps],
    ...(draft.tags?.length ? { tags: [...draft.tags] } : {}),
    ...(draft.sourceUrl ? { sourceUrl: draft.sourceUrl } : {}),
    ...(draft.sourceTitle ? { sourceTitle: draft.sourceTitle } : {}),
    ...(draft.notes ? { notes: draft.notes } : {}),
    ...("hasPhoto" in draft ? { hasPhoto: draft.hasPhoto } : {}),
    ...(photo ? { photo: toChatImage(photo) } : {}),
  };
}

export function toChatImage(photo: RecipePhotoRecord): ChatImage {
  return { mediaType: photo.mediaType, data: photo.data };
}
