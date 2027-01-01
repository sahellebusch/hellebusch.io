import { useState, type ClipboardEvent, type DragEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type {
  ChatImage,
  Preview,
  RecipeCard as RecipeCardData,
} from "@house/contract";
import { Button } from "@house/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { Textarea } from "@house/ui/components/textarea";
import { PreviewCard } from "../../health/view/preview";
import {
  chatImageAccept,
  clipboardImageFiles,
  filesToChatImages,
} from "../../../chat-images";
import { ImageThumbs } from "../../../image-thumbs";
import { repository } from "../../../model";
import { KitchenBackLink } from "./back-link";
import { RecipeCard } from "./recipe-card";
import {
  draftFromRecipe,
  RecipeForm,
  saveInputFromDraft,
  type RecipeDraft,
} from "./recipe-form";

export function AddRecipeView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [image, setImage] = useState<ChatImage>();
  const [dishPhoto, setDishPhoto] = useState<ChatImage>();
  const [imported, setImported] = useState<RecipeCardData>();
  const [draft, setDraft] = useState<RecipeDraft>();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");

  async function addFiles(files: Iterable<File>) {
    try {
      const [next] = await filesToChatImages(files);
      if (next) {
        setImage(next);
        setError("");
      }
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Couldn’t read that photo.",
      );
    }
  }

  function onPaste(event: ClipboardEvent<HTMLFieldSetElement>) {
    const files = clipboardImageFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  }

  function onDrop(event: DragEvent<HTMLFieldSetElement>) {
    event.preventDefault();
    void addFiles(event.dataTransfer.files);
  }

  const parse = useMutation({
    mutationFn: () =>
      repo.importRecipe({
        ...(url.trim() ? { url: url.trim() } : {}),
        ...(text.trim() ? { text: text.trim() } : {}),
        ...(image ? { image } : {}),
      }),
    onSuccess: (recipe) => {
      setImported(recipe);
      setDraft(draftFromRecipe(recipe));
      if (image) setDishPhoto(image);
      setError("");
    },
    onError: () => {
      setError(
        "Couldn’t read that recipe. Try another link, paste the text, or add a photo.",
      );
    },
  });

  const stage = useMutation({
    mutationFn: () =>
      repo.saveRecipe(
        saveInputFromDraft(draft!, {
          ...(imported?.id ? { id: imported.id } : {}),
          ...(imported?.sourceUrl ? { sourceUrl: imported.sourceUrl } : {}),
          ...(imported?.sourceTitle
            ? { sourceTitle: imported.sourceTitle }
            : {}),
          ...(dishPhoto ? { photo: dishPhoto } : {}),
        }),
      ),
    onSuccess: setPreview,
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
        await navigate({ to: "/kitchen" });
      }
    },
  });

  const canRead = Boolean(url.trim() || text.trim() || image);
  const canSave = Boolean(
    draft?.title.trim() &&
    draft.ingredients.some((ingredient) => ingredient.item.trim()) &&
    draft.steps.some((step) => step.text.trim()),
  );

  return (
    <fieldset
      className="kitchen-stack"
      onPaste={onPaste}
      onDrop={onDrop}
      onDragOver={(event) => event.preventDefault()}
    >
      <KitchenBackLink />
      <h1>Add recipe</h1>
      <p className="lede">Paste a recipe link, the recipe text, or a photo.</p>
      {error ? <p role="alert">{error}</p> : null}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="recipe-url">Recipe link</FieldLabel>
          <Input
            id="recipe-url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="recipe-text">Recipe text</FieldLabel>
          <Textarea
            id="recipe-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={8}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="recipe-photo">Photo to read</FieldLabel>
          <Input
            id="recipe-photo"
            type="file"
            accept={chatImageAccept}
            onChange={(event) => {
              if (event.target.files) void addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          {image ? (
            <ImageThumbs
              images={[image]}
              onRemove={() => setImage(undefined)}
            />
          ) : null}
        </Field>
      </FieldGroup>
      <Button
        disabled={parse.isPending || !canRead}
        onClick={() => parse.mutate()}
      >
        Read recipe
      </Button>
      {draft && imported ? (
        <>
          <RecipeForm draft={draft} onChange={setDraft} />
          <Field>
            <FieldLabel htmlFor="recipe-dish-photo">
              Photo for the recipe book
            </FieldLabel>
            <Input
              id="recipe-dish-photo"
              type="file"
              accept={chatImageAccept}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void filesToChatImages([file])
                  .then(([next]) => {
                    if (next) {
                      setDishPhoto(next);
                      setError("");
                    }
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
            {dishPhoto ? (
              <ImageThumbs
                images={[dishPhoto]}
                onRemove={() => setDishPhoto(undefined)}
              />
            ) : null}
          </Field>
          {canSave ? (
            <RecipeCard
              recipe={{
                ...imported,
                title: draft.title.trim() || imported.title,
                ingredients: draft.ingredients
                  .filter((ingredient) => ingredient.item.trim())
                  .map((ingredient) => ({
                    item: ingredient.item,
                    ...(ingredient.quantity
                      ? { quantity: ingredient.quantity }
                      : {}),
                    ...(ingredient.unit ? { unit: ingredient.unit } : {}),
                    ...(ingredient.note ? { note: ingredient.note } : {}),
                  })),
                steps: draft.steps
                  .map((step) => step.text.trim())
                  .filter(Boolean),
                ...(draft.summary.trim()
                  ? { summary: draft.summary.trim() }
                  : {}),
                ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
                ...(dishPhoto ? { photo: dishPhoto } : {}),
              }}
            />
          ) : null}
        </>
      ) : null}
      {draft && !preview ? (
        <Button
          disabled={stage.isPending || !canSave}
          onClick={() => stage.mutate()}
        >
          Save to recipe book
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
    </fieldset>
  );
}
