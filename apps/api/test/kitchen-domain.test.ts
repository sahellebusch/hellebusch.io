import test from "node:test";
import assert from "node:assert/strict";
import { KitchenRecipeEntity } from "../src/domains/kitchen/domain/entities/kitchen-recipe.entity";
import { KitchenRuleViolationError } from "../src/domains/kitchen/domain/errors/kitchen.error";
import { RecipeDocumentDomainService } from "../src/domains/kitchen/domain/services/recipe-document.service";
import {
  nameKey,
  recipeSearchText,
} from "../src/domains/kitchen/domain/types/kitchen.types";
import { HttpRecipeSourceAdapter } from "../src/domains/kitchen/infra/adapters/http-recipe-source.adapter";
import { decodeChatImage } from "../src/shared/chat-image";
import { createUlid } from "../src/shared/ddd/ulid";
import {
  jsonLdRecipeHtml,
  lemonPastaDraft,
  tinyPngImage,
} from "./helpers/kitchen";

function recipeInput(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: createUlid(),
    title: lemonPastaDraft.title,
    summary: lemonPastaDraft.summary ?? "",
    servings: lemonPastaDraft.servings ?? null,
    prepMinutes: lemonPastaDraft.prepMinutes ?? null,
    cookMinutes: lemonPastaDraft.cookMinutes ?? null,
    ingredients: lemonPastaDraft.ingredients,
    steps: lemonPastaDraft.steps,
    tags: lemonPastaDraft.tags ?? [],
    sourceUrl: null,
    sourceTitle: null,
    notes: "",
    hasPhoto: false,
    photo: null,
    createdBySeat: 1,
    ...overrides,
  };
}

test("KitchenRecipeEntity normalizes titles and rejects incomplete recipes", () => {
  const recipe = KitchenRecipeEntity.create({
    revision: 0,
    recipe: recipeInput({ title: "  Lemon Pasta  " }),
  });
  assert.equal(recipe.title, "Lemon Pasta");
  assert.equal(recipe.nameKey, "lemon pasta");
  assert.equal(nameKey("Lemon Pasta"), "lemon pasta");

  const snapshot = recipe.snapshot();
  (snapshot.ingredients[0] as { item: string }).item = "changed";
  assert.equal(recipe.ingredients[0]?.item, "spaghetti");

  assert.throws(
    () =>
      KitchenRecipeEntity.create({
        revision: 0,
        recipe: recipeInput({ ingredients: [] }),
      }),
    KitchenRuleViolationError,
  );
  assert.throws(
    () =>
      KitchenRecipeEntity.create({
        revision: 0,
        recipe: recipeInput({ steps: [] }),
      }),
    KitchenRuleViolationError,
  );
});

test("recipeSearchText includes title, ingredients, tags, and notes", () => {
  const text = recipeSearchText({
    title: "Lemon pasta",
    summary: "Bright weeknight pasta.",
    ingredients: lemonPastaDraft.ingredients,
    steps: lemonPastaDraft.steps,
    tags: ["pasta"],
    notes: "Use Meyer lemon",
  });
  assert.match(text, /Lemon pasta/);
  assert.match(text, /spaghetti/);
  assert.match(text, /pasta/);
  assert.match(text, /Meyer lemon/);
});

test("RecipeDocumentDomainService reads schema.org JSON-LD and visible text", () => {
  const documents = new RecipeDocumentDomainService();
  const recipe = documents.extractJsonLdRecipe(jsonLdRecipeHtml());
  assert.equal(recipe?.title, "Lemon pasta");
  assert.equal(recipe?.servings, 2);
  assert.equal(recipe?.prepMinutes, 10);
  assert.equal(recipe?.cookMinutes, 15);
  assert.equal(recipe?.ingredients[0]?.item, "8 oz spaghetti");
  assert.deepEqual(recipe?.steps, [
    "Boil the pasta.",
    "Toss with lemon and oil.",
  ]);
  assert.equal(
    documents.extractVisibleText(
      "<html><script>secret()</script><p>Boil&nbsp;pasta</p></html>",
    ),
    "Boil pasta",
  );
});

test("decodeChatImage accepts a PNG and rejects a type mismatch", () => {
  const decoded = decodeChatImage(tinyPngImage);
  assert.equal(decoded.mediaType, "image/png");
  assert.ok(decoded.data.length > 0);
  assert.throws(() =>
    decodeChatImage({ mediaType: "image/jpeg", data: tinyPngImage.data }),
  );
});

test("HttpRecipeSourceAdapter rejects private and non-http recipe links", async () => {
  const source = new HttpRecipeSourceAdapter();
  await assert.rejects(() => source.fetch("file:///etc/passwd"));
  await assert.rejects(() => source.fetch("http://127.0.0.1/recipe"));
  await assert.rejects(() => source.fetch("http://localhost/recipe"));
  await assert.rejects(() => source.fetch("http://192.168.0.10/recipe"));
  await assert.rejects(() => source.fetch("http://10.0.0.8/recipe"));
  await assert.rejects(() => source.fetch("http://[::1]/recipe"));
});
