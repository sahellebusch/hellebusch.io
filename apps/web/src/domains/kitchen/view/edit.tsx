import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Preview } from "@house/contract";
import { Button } from "@house/ui/components/button";
import { PreviewCard } from "../../health/view/preview";
import { repository } from "../../../model";
import { kitchenKeys } from "../model";
import { KitchenBackLink } from "./back-link";
import {
  draftFromRecipe,
  RecipeForm,
  saveInputFromDraft,
  type RecipeDraft,
} from "./recipe-form";

export function EditRecipeView({
  sessionKey,
  recipeId,
}: {
  sessionKey: string;
  recipeId: string;
}) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<RecipeDraft>();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const recipe = useQuery({
    queryKey: kitchenKeys.recipe(sessionKey, recipeId),
    queryFn: () => repo.getRecipe({ id: recipeId }),
  });

  useEffect(() => {
    if (recipe.data && !draft) setDraft(draftFromRecipe(recipe.data));
  }, [recipe.data, draft]);

  const stage = useMutation({
    mutationFn: () =>
      repo.saveRecipe(
        saveInputFromDraft(draft!, {
          id: recipe.data!.id,
          sourceUrl: recipe.data!.sourceUrl,
          sourceTitle: recipe.data!.sourceTitle,
        }),
      ),
    onSuccess: (next) => {
      setPreview(next);
      setError("");
    },
    onError: () => {
      setError("Couldn’t prepare that recipe to save.");
    },
  });

  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: async (result) => {
      setPreview(undefined);
      if (result.committed) {
        await cache.invalidateQueries({ queryKey: ["kitchen"] });
        await navigate({
          to: "/kitchen/recipes/$recipeId",
          params: { recipeId },
        });
      }
    },
  });

  if (recipe.isPending) return <p>Loading recipe…</p>;
  if (recipe.isError || !recipe.data) {
    return (
      <div className="kitchen-stack">
        <KitchenBackLink />
        <p role="alert">That recipe was not found.</p>
      </div>
    );
  }

  const canSave = Boolean(
    draft?.title.trim() &&
    draft.ingredients.some((ingredient) => ingredient.item.trim()) &&
    draft.steps.some((step) => step.text.trim()),
  );

  return (
    <div className="kitchen-stack">
      <KitchenBackLink />
      <h1>Edit recipe</h1>
      <p className="lede">
        Add or change ingredients, steps, and the rest of the recipe.
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {draft ? <RecipeForm draft={draft} onChange={setDraft} /> : null}
      {draft && !preview ? (
        <Button
          disabled={stage.isPending || !canSave}
          onClick={() => stage.mutate()}
        >
          Save changes
        </Button>
      ) : null}
      {preview ? (
        <PreviewCard
          preview={preview}
          busy={decide.isPending}
          onConfirm={() => decide.mutate(true)}
          onCancel={() => decide.mutate(false)}
        />
      ) : null}
    </div>
  );
}
