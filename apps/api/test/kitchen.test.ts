import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { createApp } from "../src/app";
import { withTestStore } from "./helpers/fixtures";
import {
  jsonLdRecipeHtml,
  lemonPastaDraft,
  MockRecipeDraftAdapter,
  MockRecipeSourceAdapter,
  tinyPngImage,
} from "./helpers/kitchen";

async function signIn(
  t: { after: (fn: () => unknown) => void },
  kitchen?: {
    source?: MockRecipeSourceAdapter;
    draft?: MockRecipeDraftAdapter;
  },
) {
  const store = await withTestStore(t);
  const sean = randomUUID();
  const kelly = randomUUID();
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
  });
  const app = await createApp(store, undefined, kitchen);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const url = await app.getUrl();
  const post = async (
    action: string,
    input: object = {},
    headers: Record<string, string> = {},
  ) => {
    const res = await fetch(`${url}/api/v1/${action}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:5173",
        ...headers,
      },
      body: JSON.stringify(input),
    });
    return {
      status: res.status,
      body: await res.json(),
      cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
    };
  };
  const login = async (username: string, password: string) => {
    const result = await post("identity.login", { username, password });
    assert.equal(result.status, 200);
    return {
      cookie: result.cookie,
      "x-session-key": result.body.sessionKey as string,
    };
  };
  return {
    post,
    sean: await login("sean", sean),
    kelly: await login("kelly", kelly),
    store,
  };
}

const saveInput = {
  title: lemonPastaDraft.title,
  summary: lemonPastaDraft.summary,
  servings: lemonPastaDraft.servings,
  prepMinutes: lemonPastaDraft.prepMinutes,
  cookMinutes: lemonPastaDraft.cookMinutes,
  ingredients: lemonPastaDraft.ingredients,
  steps: lemonPastaDraft.steps,
  tags: lemonPastaDraft.tags,
};

test("kitchen save stays pending until confirm, then both seats share the book", async (t) => {
  const { post, sean, kelly, store } = await signIn(t);

  const staged = await post("kitchen.saveRecipe", saveInput, sean);
  assert.equal(staged.status, 200);
  assert.equal(staged.body.recipe.title, "Lemon pasta");
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );

  const cancelled = await post(
    "chat.decide",
    { id: staged.body.id, confirm: false },
    sean,
  );
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.committed, false);
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );

  const preview = await post("kitchen.saveRecipe", saveInput, sean);
  const saved = await post(
    "chat.decide",
    { id: preview.body.id, confirm: true },
    sean,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.body.committed, true);

  const listed = await post("kitchen.listRecipes", {}, kelly);
  assert.equal(listed.status, 200);
  assert.equal(listed.body.items[0].title, "Lemon pasta");
  assert.equal(listed.body.items[0].ingredientCount, 3);
  assert.equal(listed.body.items[0].stepCount, 2);

  const opened = await post(
    "kitchen.getRecipe",
    { title: "Lemon pasta" },
    kelly,
  );
  assert.equal(opened.status, 200);
  assert.equal(opened.body.ingredients[1].item, "lemon");

  const duplicate = await post("kitchen.saveRecipe", saveInput, kelly);
  assert.equal(duplicate.status, 400);

  const rows = await store.connection.pool.query(
    "SELECT created_by_seat FROM kitchen_recipes",
  );
  assert.equal(rows.rows[0].created_by_seat, 1);
  const seatColumn = await store.connection.pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'kitchen_recipes' AND column_name = 'seat'`,
  );
  assert.equal(seatColumn.rows.length, 0);
});

test("kitchen save updates a recipe with new ingredients and steps", async (t) => {
  const { post, sean, kelly } = await signIn(t);
  const preview = await post("kitchen.saveRecipe", saveInput, sean);
  await post("chat.decide", { id: preview.body.id, confirm: true }, sean);
  const opened = await post(
    "kitchen.getRecipe",
    { title: "Lemon pasta" },
    sean,
  );

  const staged = await post(
    "kitchen.saveRecipe",
    {
      ...saveInput,
      id: opened.body.id,
      ingredients: [
        ...saveInput.ingredients,
        { quantity: "1", unit: "tsp", item: "black pepper" },
      ],
      steps: [...saveInput.steps, "Finish with pepper."],
      notes: "Salt the pasta water.",
    },
    kelly,
  );
  assert.equal(staged.status, 200);
  assert.equal(staged.body.title, "Update Lemon pasta");
  assert.equal(
    (await post("kitchen.getRecipe", { id: opened.body.id }, sean)).body
      .ingredients.length,
    3,
  );

  const cancelled = await post(
    "chat.decide",
    { id: staged.body.id, confirm: false },
    kelly,
  );
  assert.equal(cancelled.body.committed, false);
  assert.equal(
    (await post("kitchen.getRecipe", { id: opened.body.id }, sean)).body.steps
      .length,
    2,
  );

  const update = await post(
    "kitchen.saveRecipe",
    {
      ...saveInput,
      id: opened.body.id,
      ingredients: [
        ...saveInput.ingredients,
        { quantity: "1", unit: "tsp", item: "black pepper" },
      ],
      steps: [...saveInput.steps, "Finish with pepper."],
      notes: "Salt the pasta water.",
    },
    kelly,
  );
  const saved = await post(
    "chat.decide",
    { id: update.body.id, confirm: true },
    kelly,
  );
  assert.equal(saved.body.committed, true);

  const edited = await post("kitchen.getRecipe", { id: opened.body.id }, sean);
  assert.equal(edited.status, 200);
  assert.equal(edited.body.ingredients[3].item, "black pepper");
  assert.equal(edited.body.steps[2], "Finish with pepper.");
  assert.equal(edited.body.notes, "Salt the pasta water.");

  const other = await post(
    "kitchen.saveRecipe",
    { ...saveInput, title: "Garlic pasta" },
    sean,
  );
  await post("chat.decide", { id: other.body.id, confirm: true }, sean);
  const clash = await post(
    "kitchen.saveRecipe",
    { ...saveInput, id: opened.body.id, title: "Garlic pasta" },
    sean,
  );
  assert.equal(clash.status, 400);
});

test("kitchen search finds saved recipes by ingredient and dinner words", async (t) => {
  const { post, sean } = await signIn(t);
  const preview = await post("kitchen.saveRecipe", saveInput, sean);
  await post("chat.decide", { id: preview.body.id, confirm: true }, sean);

  const chicken = await post(
    "kitchen.saveRecipe",
    {
      title: "Chicken rice",
      summary: "Simple chicken dinner.",
      ingredients: [
        { quantity: "1", unit: "lb", item: "chicken thighs" },
        { quantity: "1", unit: "cup", item: "rice" },
      ],
      steps: ["Season the chicken.", "Simmer with rice."],
      tags: ["chicken", "dinner"],
    },
    sean,
  );
  await post("chat.decide", { id: chicken.body.id, confirm: true }, sean);

  const found = await post(
    "kitchen.searchRecipes",
    { query: "chicken dinner" },
    sean,
  );
  assert.equal(found.status, 200);
  assert.equal(found.body.items[0].title, "Chicken rice");

  const lemon = await post(
    "kitchen.searchRecipes",
    { query: "pasta lemon" },
    sean,
  );
  assert.equal(lemon.body.items[0].title, "Lemon pasta");
});

test("kitchen import parses JSON-LD, structures paste, and rejects private links", async (t) => {
  const source = new MockRecipeSourceAdapter();
  const draft = new MockRecipeDraftAdapter();
  source.pages.set("https://example.com/lemon-pasta", {
    url: "https://example.com/lemon-pasta",
    title: "Lemon pasta",
    html: jsonLdRecipeHtml(),
  });
  const { post, sean } = await signIn(t, { source, draft });

  const imported = await post(
    "kitchen.importRecipe",
    { url: "https://example.com/lemon-pasta" },
    sean,
  );
  assert.equal(imported.status, 200);
  assert.equal(imported.body.title, "Lemon pasta");
  assert.equal(imported.body.sourceUrl, "https://example.com/lemon-pasta");
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );

  const pasted = await post(
    "kitchen.importRecipe",
    { text: "Lemon pasta\n8 oz spaghetti\nBoil the pasta." },
    sean,
  );
  assert.equal(pasted.status, 200);
  assert.equal(pasted.body.title, "Lemon pasta");
  assert.match(draft.lastText ?? "", /spaghetti/);

  const photo = await post(
    "kitchen.importRecipe",
    { image: tinyPngImage },
    sean,
  );
  assert.equal(photo.status, 200);
  assert.equal(photo.body.title, "Lemon pasta");
  assert.equal(draft.lastImageType, "image/png");
  assert.ok((draft.lastImageBytes ?? 0) > 0);
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );
});

test("kitchen image import rejects bad media types and oversized photos", async (t) => {
  const draft = new MockRecipeDraftAdapter();
  const { post, sean } = await signIn(t, { draft });

  const gif = await post(
    "kitchen.importRecipe",
    { image: { mediaType: "image/gif", data: tinyPngImage.data } },
    sean,
  );
  assert.equal(gif.status, 400);

  const mismatch = await post(
    "kitchen.importRecipe",
    { image: { mediaType: "image/jpeg", data: tinyPngImage.data } },
    sean,
  );
  assert.equal(mismatch.status, 400);

  const oversized = await post(
    "kitchen.importRecipe",
    {
      image: {
        mediaType: "image/png",
        data: "A".repeat(2_000_001),
      },
    },
    sean,
  );
  assert.equal(oversized.status, 400);
  assert.equal(draft.lastImageBytes, undefined);
});

test("kitchen saveRecipe accepts a photo larger than the default JSON limit", async (t) => {
  const { post, sean } = await signIn(t);
  const bytes = Buffer.alloc(120_000, 7);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  const staged = await post(
    "kitchen.saveRecipe",
    {
      ...saveInput,
      photo: { mediaType: "image/jpeg", data: bytes.toString("base64") },
    },
    sean,
  );
  assert.equal(staged.status, 200);
  assert.equal(staged.body.recipe.hasPhoto, true);
});

test("kitchen recipe photos stay pending until confirm and show in the book", async (t) => {
  const { post, sean, kelly } = await signIn(t);

  const staged = await post(
    "kitchen.saveRecipe",
    { ...saveInput, photo: tinyPngImage },
    sean,
  );
  assert.equal(staged.status, 200);
  assert.equal(staged.body.recipe.hasPhoto, true);
  assert.equal(staged.body.recipe.photo.mediaType, "image/png");
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );

  const saved = await post(
    "chat.decide",
    { id: staged.body.id, confirm: true },
    sean,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.body.committed, true);

  const listed = await post("kitchen.listRecipes", {}, kelly);
  assert.equal(listed.body.items[0].hasPhoto, true);
  assert.equal(listed.body.items[0].photo, undefined);

  const opened = await post(
    "kitchen.getRecipe",
    { title: "Lemon pasta" },
    kelly,
  );
  assert.equal(opened.body.hasPhoto, true);
  assert.equal(opened.body.photo.mediaType, "image/png");

  const photo = await post(
    "kitchen.getRecipePhoto",
    { id: opened.body.id },
    kelly,
  );
  assert.equal(photo.status, 200);
  assert.equal(photo.body.photo.mediaType, "image/png");

  const kept = await post(
    "kitchen.saveRecipe",
    { ...saveInput, id: opened.body.id, notes: "Use Meyer lemon" },
    sean,
  );
  await post("chat.decide", { id: kept.body.id, confirm: true }, sean);
  const afterKeep = await post(
    "kitchen.getRecipePhoto",
    { id: opened.body.id },
    sean,
  );
  assert.equal(afterKeep.body.photo.mediaType, "image/png");

  const cleared = await post(
    "kitchen.saveRecipe",
    { ...saveInput, id: opened.body.id, clearPhoto: true },
    sean,
  );
  await post("chat.decide", { id: cleared.body.id, confirm: true }, sean);
  const afterClear = await post(
    "kitchen.getRecipe",
    { id: opened.body.id },
    sean,
  );
  assert.equal(afterClear.body.hasPhoto, false);
  assert.equal(afterClear.body.photo, undefined);

  const badPhoto = await post(
    "kitchen.saveRecipe",
    {
      ...saveInput,
      title: "Bad photo pasta",
      photo: { mediaType: "image/jpeg", data: tinyPngImage.data },
    },
    sean,
  );
  assert.equal(badPhoto.status, 400);
});

test("kitchen import rejects private recipe links", async (t) => {
  const { post, sean } = await signIn(t);
  const blocked = await post(
    "kitchen.importRecipe",
    { url: "http://127.0.0.1/secret" },
    sean,
  );
  assert.equal(blocked.status, 400);
});
