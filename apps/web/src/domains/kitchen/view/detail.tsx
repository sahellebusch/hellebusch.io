import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ChatImage, Preview, Recipe } from "@house/contract";
import { Camera, MoreHorizontal, Pencil } from "lucide-react";
import { Button } from "@house/ui/components/button";
import { PreviewCard } from "../../health/view/preview";
import { chatImageAccept, filesToChatImages } from "../../../chat-images";
import { ImageThumbs } from "../../../image-thumbs";
import { repository } from "../../../model";
import { kitchenKeys } from "../model";
import { KitchenBackLink } from "./back-link";
import { RecipeCard, recipeCountLine } from "./recipe-card";
import { RecipePhoto } from "./recipe-photo";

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
  embedded = false,
}: {
  sessionKey: string;
  recipeId: string;
  embedded?: boolean;
}) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const photoInput = useRef<HTMLInputElement>(null);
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

  function choosePhoto(file: File | undefined) {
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
  }

  if (recipe.isPending) return <p>Loading recipe…</p>;
  if (recipe.isError || !recipe.data) {
    return (
      <div className="kitchen-stack">
        {embedded ? null : <KitchenBackLink />}
        <p role="alert">That recipe was not found.</p>
      </div>
    );
  }

  const photoLabel = recipe.data.hasPhoto ? "Change photo" : "Add photo";

  return (
    <div className="kitchen-stack">
      {embedded ? null : <KitchenBackLink />}
      <article className="recipe-sheet">
        <header className="recipe-sheet-header">
          <div>
            <h2>{recipe.data.title}</h2>
            <p>
              {recipeCountLine(
                recipe.data.ingredients.length,
                recipe.data.steps.length,
              )}
            </p>
          </div>
          <div className="recipe-sheet-actions">
            <Button
              variant="outline"
              render={
                <Link
                  to="/kitchen/recipes/$recipeId/edit"
                  params={{ recipeId: recipe.data.id }}
                />
              }
            >
              <Pencil data-icon="inline-start" />
              Edit recipe
            </Button>
            <details className="recipe-sheet-menu">
              <summary aria-label="Recipe photo and options">
                <MoreHorizontal />
              </summary>
              <div className="recipe-sheet-menu-panel">
                <button
                  type="button"
                  onClick={() => photoInput.current?.click()}
                >
                  {photoLabel}
                </button>
                {recipe.data.hasPhoto && !preview ? (
                  <button
                    type="button"
                    disabled={stage.isPending}
                    onClick={() => stage.mutate({ clearPhoto: true })}
                  >
                    Remove photo
                  </button>
                ) : null}
              </div>
            </details>
          </div>
        </header>
        <div className="recipe-sheet-body">
          <div className="recipe-sheet-photo-wrap">
            <RecipePhoto
              sessionKey={sessionKey}
              recipe={recipe.data}
              alt={recipe.data.title}
              className="recipe-sheet-photo"
            />
            <button
              type="button"
              className="recipe-photo-action"
              onClick={() => photoInput.current?.click()}
            >
              <Camera />
              {photoLabel}
            </button>
            <input
              ref={photoInput}
              className="recipe-photo-input"
              type="file"
              accept={chatImageAccept}
              aria-label={photoLabel}
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                choosePhoto(file);
              }}
            />
          </div>
          {pendingPhoto ? (
            <ImageThumbs
              images={[pendingPhoto]}
              onRemove={() => setPendingPhoto(undefined)}
            />
          ) : null}
          <RecipeCard
            recipe={recipe.data}
            variant="sheet"
            sessionKey={sessionKey}
          />
        </div>
      </article>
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
