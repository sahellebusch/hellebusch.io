import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ChatImage, Preview, Recipe } from "@house/contract";
import { Button } from "@house/ui/components/button";
import { Field, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { PreviewCard } from "../../health/view/preview";
import { chatImageAccept, filesToChatImages } from "../../../chat-images";
import { ImageThumbs } from "../../../image-thumbs";
import { repository } from "../../../model";
import { kitchenKeys } from "../model";
import { KitchenBackLink } from "./back-link";
import { RecipeCard } from "./recipe-card";

function saveInputFromRecipe(
  recipe: Recipe,
  photo?: { photo?: ChatImage; clearPhoto?: boolean },
) {
  return {
    id: recipe.id,
    title: recipe.title,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    ...(recipe.summary ? { summary: recipe.summary } : {}),
    ...(recipe.servings ? { servings: recipe.servings } : {}),
    ...(recipe.prepMinutes !== undefined
      ? { prepMinutes: recipe.prepMinutes }
      : {}),
    ...(recipe.cookMinutes !== undefined
      ? { cookMinutes: recipe.cookMinutes }
      : {}),
    ...(recipe.tags ? { tags: recipe.tags } : {}),
    ...(recipe.sourceUrl ? { sourceUrl: recipe.sourceUrl } : {}),
    ...(recipe.sourceTitle ? { sourceTitle: recipe.sourceTitle } : {}),
    ...(recipe.notes ? { notes: recipe.notes } : {}),
    ...(photo?.photo ? { photo: photo.photo } : {}),
    ...(photo?.clearPhoto ? { clearPhoto: true } : {}),
  };
}

export function RecipeDetailView({
  sessionKey,
  recipeId,
}: {
  sessionKey: string;
  recipeId: string;
}) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const [pendingPhoto, setPendingPhoto] = useState<ChatImage>();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const recipe = useQuery({
    queryKey: kitchenKeys.recipe(sessionKey, recipeId),
    queryFn: () => repo.getRecipe({ id: recipeId }),
  });

  const stage = useMutation({
    mutationFn: (photo: { photo?: ChatImage; clearPhoto?: boolean }) =>
      repo.saveRecipe(saveInputFromRecipe(recipe.data!, photo)),
    onSuccess: setPreview,
    onError: () => {
      setError("Couldn’t prepare that photo to save.");
    },
  });

  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: async (result) => {
      setPreview(undefined);
      setPendingPhoto(undefined);
      if (result.committed) {
        await cache.invalidateQueries({ queryKey: ["kitchen"] });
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

  return (
    <div className="kitchen-stack">
      <KitchenBackLink />
      <h1>{recipe.data.title}</h1>
      {recipe.data.summary ? (
        <p className="lede">{recipe.data.summary}</p>
      ) : null}
      <Button
        variant="outline"
        render={
          <Link
            to="/kitchen/recipes/$recipeId/edit"
            params={{ recipeId: recipe.data.id }}
          />
        }
      >
        Edit recipe
      </Button>
      <RecipeCard
        recipe={recipe.data}
        variant="sheet"
        sessionKey={sessionKey}
      />
      <Field>
        <FieldLabel htmlFor="recipe-photo">
          {recipe.data.hasPhoto ? "Change photo" : "Add photo"}
        </FieldLabel>
        <Input
          id="recipe-photo"
          type="file"
          accept={chatImageAccept}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void filesToChatImages([file])
              .then(([next]) => {
                if (!next) return;
                setPendingPhoto(next);
                setError("");
                stage.mutate({ photo: next });
              })
              .catch((caught: unknown) => {
                setError(
                  caught instanceof Error
                    ? caught.message
                    : "Couldn’t read that photo.",
                );
              });
          }}
        />
        {pendingPhoto ? (
          <ImageThumbs
            images={[pendingPhoto]}
            onRemove={() => setPendingPhoto(undefined)}
          />
        ) : null}
      </Field>
      {recipe.data.hasPhoto && !preview ? (
        <Button
          variant="outline"
          disabled={stage.isPending}
          onClick={() => stage.mutate({ clearPhoto: true })}
        >
          Remove photo
        </Button>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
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
