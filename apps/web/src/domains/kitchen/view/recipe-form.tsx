import type {
  RecipeCard,
  RecipeIngredient,
  SaveRecipeInput,
} from "@house/contract";
import { Button } from "@house/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { Textarea } from "@house/ui/components/textarea";

export type RecipeDraftIngredient = RecipeIngredient & { key: string };
export type RecipeDraftStep = { key: string; text: string };

export type RecipeDraft = {
  title: string;
  summary: string;
  servings: string;
  prepMinutes: string;
  cookMinutes: string;
  ingredients: RecipeDraftIngredient[];
  steps: RecipeDraftStep[];
  tags: string;
  notes: string;
};

function rowKey() {
  return crypto.randomUUID();
}

const emptyIngredient = (): RecipeDraftIngredient => ({
  key: rowKey(),
  item: "",
});

const emptyStep = (): RecipeDraftStep => ({ key: rowKey(), text: "" });

export function draftFromRecipe(recipe: RecipeCard): RecipeDraft {
  return {
    title: recipe.title,
    summary: recipe.summary ?? "",
    servings: recipe.servings?.toString() ?? "",
    prepMinutes: recipe.prepMinutes?.toString() ?? "",
    cookMinutes: recipe.cookMinutes?.toString() ?? "",
    ingredients: recipe.ingredients.length
      ? recipe.ingredients.map((ingredient) => ({
          ...ingredient,
          key: rowKey(),
        }))
      : [emptyIngredient()],
    steps: recipe.steps.length
      ? recipe.steps.map((text) => ({ key: rowKey(), text }))
      : [emptyStep()],
    tags: recipe.tags?.join(", ") ?? "",
    notes: recipe.notes ?? "",
  };
}

function optionalNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function saveInputFromDraft(
  draft: RecipeDraft,
  extras: {
    id?: string;
    sourceUrl?: string;
    sourceTitle?: string;
    photo?: SaveRecipeInput["photo"];
    clearPhoto?: boolean;
  } = {},
): SaveRecipeInput {
  const ingredients = draft.ingredients
    .map((ingredient) => ({
      item: ingredient.item.trim(),
      ...(ingredient.quantity?.trim()
        ? { quantity: ingredient.quantity.trim() }
        : {}),
      ...(ingredient.unit?.trim() ? { unit: ingredient.unit.trim() } : {}),
      ...(ingredient.note?.trim() ? { note: ingredient.note.trim() } : {}),
    }))
    .filter((ingredient) => ingredient.item);
  const steps = draft.steps.map((step) => step.text.trim()).filter(Boolean);
  const tags = draft.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  const servings = optionalNumber(draft.servings);
  const prepMinutes = optionalNumber(draft.prepMinutes);
  const cookMinutes = optionalNumber(draft.cookMinutes);
  return {
    ...(extras.id ? { id: extras.id } : {}),
    title: draft.title.trim(),
    ingredients,
    steps,
    summary: draft.summary.trim(),
    tags,
    notes: draft.notes.trim(),
    ...(servings !== undefined ? { servings } : {}),
    ...(prepMinutes !== undefined ? { prepMinutes } : {}),
    ...(cookMinutes !== undefined ? { cookMinutes } : {}),
    ...(extras.sourceUrl ? { sourceUrl: extras.sourceUrl } : {}),
    ...(extras.sourceTitle ? { sourceTitle: extras.sourceTitle } : {}),
    ...(extras.photo ? { photo: extras.photo } : {}),
    ...(extras.clearPhoto ? { clearPhoto: true } : {}),
  };
}

export function RecipeForm({
  draft,
  onChange,
}: {
  draft: RecipeDraft;
  onChange: (draft: RecipeDraft) => void;
}) {
  function patch(next: Partial<RecipeDraft>) {
    onChange({ ...draft, ...next });
  }

  function patchIngredient(key: string, next: Partial<RecipeIngredient>) {
    patch({
      ingredients: draft.ingredients.map((ingredient) =>
        ingredient.key === key ? { ...ingredient, ...next } : ingredient,
      ),
    });
  }

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="edit-recipe-title">Title</FieldLabel>
        <Input
          id="edit-recipe-title"
          value={draft.title}
          onChange={(event) => patch({ title: event.target.value })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="edit-recipe-summary">Summary</FieldLabel>
        <Textarea
          id="edit-recipe-summary"
          value={draft.summary}
          onChange={(event) => patch({ summary: event.target.value })}
          rows={2}
        />
      </Field>
      <div className="recipe-form-meta">
        <Field>
          <FieldLabel htmlFor="edit-recipe-servings">Servings</FieldLabel>
          <Input
            id="edit-recipe-servings"
            inputMode="numeric"
            value={draft.servings}
            onChange={(event) => patch({ servings: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="edit-recipe-prep">Prep minutes</FieldLabel>
          <Input
            id="edit-recipe-prep"
            inputMode="numeric"
            value={draft.prepMinutes}
            onChange={(event) => patch({ prepMinutes: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="edit-recipe-cook">Cook minutes</FieldLabel>
          <Input
            id="edit-recipe-cook"
            inputMode="numeric"
            value={draft.cookMinutes}
            onChange={(event) => patch({ cookMinutes: event.target.value })}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel>Ingredients</FieldLabel>
        <div className="recipe-form-list">
          {draft.ingredients.map((ingredient, index) => (
            <div className="recipe-form-ingredient" key={ingredient.key}>
              <Input
                aria-label={`Ingredient ${index + 1} quantity`}
                placeholder="Qty"
                value={ingredient.quantity ?? ""}
                onChange={(event) =>
                  patchIngredient(ingredient.key, {
                    quantity: event.target.value,
                  })
                }
              />
              <Input
                aria-label={`Ingredient ${index + 1} unit`}
                placeholder="Unit"
                value={ingredient.unit ?? ""}
                onChange={(event) =>
                  patchIngredient(ingredient.key, { unit: event.target.value })
                }
              />
              <Input
                aria-label={`Ingredient ${index + 1} item`}
                placeholder="Ingredient"
                value={ingredient.item}
                onChange={(event) =>
                  patchIngredient(ingredient.key, { item: event.target.value })
                }
              />
              <Input
                aria-label={`Ingredient ${index + 1} note`}
                placeholder="Note"
                value={ingredient.note ?? ""}
                onChange={(event) =>
                  patchIngredient(ingredient.key, { note: event.target.value })
                }
              />
              <Button
                type="button"
                variant="outline"
                disabled={draft.ingredients.length === 1}
                onClick={() =>
                  patch({
                    ingredients: draft.ingredients.filter(
                      (current) => current.key !== ingredient.key,
                    ),
                  })
                }
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={draft.ingredients.length >= 40}
          onClick={() =>
            patch({ ingredients: [...draft.ingredients, emptyIngredient()] })
          }
        >
          Add ingredient
        </Button>
      </Field>
      <Field>
        <FieldLabel>Steps</FieldLabel>
        <div className="recipe-form-list">
          {draft.steps.map((step, index) => (
            <div className="recipe-form-step" key={step.key}>
              <Textarea
                aria-label={`Step ${index + 1}`}
                value={step.text}
                rows={2}
                onChange={(event) =>
                  patch({
                    steps: draft.steps.map((current) =>
                      current.key === step.key
                        ? { ...current, text: event.target.value }
                        : current,
                    ),
                  })
                }
              />
              <Button
                type="button"
                variant="outline"
                disabled={draft.steps.length === 1}
                onClick={() =>
                  patch({
                    steps: draft.steps.filter(
                      (current) => current.key !== step.key,
                    ),
                  })
                }
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={draft.steps.length >= 40}
          onClick={() => patch({ steps: [...draft.steps, emptyStep()] })}
        >
          Add step
        </Button>
      </Field>
      <Field>
        <FieldLabel htmlFor="edit-recipe-tags">Tags</FieldLabel>
        <Input
          id="edit-recipe-tags"
          value={draft.tags}
          onChange={(event) => patch({ tags: event.target.value })}
          placeholder="dinner, pasta"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="edit-recipe-notes">Notes</FieldLabel>
        <Textarea
          id="edit-recipe-notes"
          value={draft.notes}
          onChange={(event) => patch({ notes: event.target.value })}
          rows={3}
        />
      </Field>
    </FieldGroup>
  );
}
