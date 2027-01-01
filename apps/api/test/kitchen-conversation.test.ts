import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import type { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { createApp } from "../src/app";
import { mockChatModel } from "./helpers/chat-model";
import { withTestStore } from "./helpers/fixtures";
import {
  jsonLdRecipeHtml,
  lemonPastaDraft,
  MockRecipeDraftAdapter,
  MockRecipeSourceAdapter,
  tinyPngImage,
} from "./helpers/kitchen";
import type { TestContext } from "./helpers/postgres";

function call(toolName: string, args: object): LanguageModelV4GenerateResult {
  return {
    content: [
      {
        type: "tool-call",
        toolCallId: randomUUID(),
        toolName,
        input: JSON.stringify(args),
      },
    ],
    finishReason: { unified: "tool-calls", raw: undefined },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
    warnings: [],
  };
}

function say(text: string): LanguageModelV4GenerateResult {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: "stop", raw: undefined },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
    warnings: [],
  };
}

function assertHelpful(text: string) {
  assert.doesNotMatch(
    text,
    /kitchen ui|open kitchen|recipe book page|fill (in |out )?a form|use the kitchen/i,
  );
}

async function signedIn(
  t: TestContext,
  model: MockLanguageModelV4,
  kitchen: {
    source: MockRecipeSourceAdapter;
    draft: MockRecipeDraftAdapter;
  },
) {
  const store = await withTestStore(t);
  const sean = `sean-${randomUUID()}-secret`;
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(`kelly-${randomUUID()}-secret`),
  });
  const app = await createApp(store, model, undefined, kitchen);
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
      headers: {
        cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
        "x-session-key": "",
      },
    };
  };
  const login = await post("identity.login", {
    username: "sean",
    password: sean,
  });
  assert.equal(login.status, 200);
  return {
    post,
    sean: {
      cookie: login.headers.cookie,
      "x-session-key": login.body.sessionKey as string,
    },
  };
}

async function saveLemonPasta(
  post: Awaited<ReturnType<typeof signedIn>>["post"],
  sean: Record<string, string>,
) {
  const preview = await post(
    "kitchen.saveRecipe",
    {
      title: lemonPastaDraft.title,
      summary: lemonPastaDraft.summary,
      servings: lemonPastaDraft.servings,
      ingredients: lemonPastaDraft.ingredients,
      steps: lemonPastaDraft.steps,
      tags: lemonPastaDraft.tags,
    },
    sean,
  );
  assert.equal(preview.status, 200);
  const saved = await post(
    "chat.decide",
    { id: preview.body.id, confirm: true },
    sean,
  );
  assert.equal(saved.status, 200);
}

function kitchenMocks() {
  const source = new MockRecipeSourceAdapter();
  const draft = new MockRecipeDraftAdapter();
  source.pages.set("https://example.com/lemon-pasta", {
    url: "https://example.com/lemon-pasta",
    title: "Lemon pasta",
    html: jsonLdRecipeHtml(),
  });
  return { source, draft };
}

test("chat lists the household recipe book without sending people to Kitchen", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("listRecipes", {}),
      say("You have lemon pasta in the recipe book."),
    ],
  });
  const kitchen = kitchenMocks();
  const { post, sean } = await signedIn(t, model, kitchen);
  await saveLemonPasta(post, sean);

  const reply = await post(
    "chat.send",
    { message: "What's in the recipe book?" },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.match(reply.body.text, /lemon pasta/i);
  assertHelpful(reply.body.text);
  assert.equal(reply.body.preview, undefined);
});

test("chat opens a saved recipe card", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("getRecipe", { title: "Lemon pasta" }),
      say("Here’s the lemon pasta from the book."),
    ],
  });
  const { post, sean } = await signedIn(t, model, kitchenMocks());
  await saveLemonPasta(post, sean);

  const reply = await post(
    "chat.send",
    { message: "Open the lemon pasta." },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.recipes[0].title, "Lemon pasta");
  assert.equal(reply.body.recipes[0].ingredients[0].item, "spaghetti");
  assertHelpful(reply.body.text);
});

test("chat searches the saved book for dinner", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("searchRecipes", { query: "lemon pasta" }),
      say("Lemon pasta is the closest dinner in the book."),
    ],
  });
  const { post, sean } = await signedIn(t, model, kitchenMocks());
  await saveLemonPasta(post, sean);

  const reply = await post(
    "chat.send",
    { message: "What should we make with lemon pasta ingredients?" },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.recipes[0].title, "Lemon pasta");
  assertHelpful(reply.body.text);
});

test("chat imports a recipe link and keeps the draft unsaved", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("importRecipe", { url: "https://example.com/lemon-pasta" }),
      say("I read lemon pasta from that link. Say if you want it saved."),
    ],
  });
  const { post, sean } = await signedIn(t, model, kitchenMocks());

  const reply = await post(
    "chat.send",
    { message: "Import https://example.com/lemon-pasta" },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.recipes[0].title, "Lemon pasta");
  assert.equal(reply.body.preview, undefined);
  assertHelpful(reply.body.text);
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );
});

test("chat imports pasted recipe text", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("importRecipe", {
        text: "Lemon pasta\n8 oz spaghetti\n1 lemon\nBoil the pasta.",
      }),
      say("I turned that paste into a lemon pasta draft."),
    ],
  });
  const kitchen = kitchenMocks();
  const { post, sean } = await signedIn(t, model, kitchen);

  const reply = await post(
    "chat.send",
    {
      message:
        "Here's a recipe:\nLemon pasta\n8 oz spaghetti\n1 lemon\nBoil the pasta.",
    },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.recipes[0].title, "Lemon pasta");
  assert.match(kitchen.draft.lastText ?? "", /spaghetti/);
  assertHelpful(reply.body.text);
});

test("chat imports a recipe photo and keeps the draft unsaved", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      call("importRecipe", {}),
      say("I read lemon pasta from that photo. Say if you want it saved."),
    ],
  });
  const kitchen = kitchenMocks();
  const { post, sean } = await signedIn(t, model, kitchen);

  const reply = await post(
    "chat.send",
    { message: "", images: [tinyPngImage] },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.recipes[0].title, "Lemon pasta");
  assert.equal(reply.body.preview, undefined);
  assert.equal(kitchen.draft.lastImageType, "image/png");
  assertHelpful(reply.body.text);
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );

  const opened = await post(
    "chat.getConversation",
    { id: reply.body.conversationId },
    sean,
  );
  assert.equal(opened.status, 200);
  assert.equal(opened.body.turns[0].images[0].mediaType, "image/png");
});

test("chat answers a non-recipe photo without importing a recipe", async (t) => {
  const model = mockChatModel({
    doGenerate: async (call) => {
      const prompt = JSON.stringify(call.prompt);
      assert.match(prompt, /image\/png/);
      return say("That photo looks like a handwritten grocery list.");
    },
  });
  const kitchen = kitchenMocks();
  const { post, sean } = await signedIn(t, model, kitchen);

  const reply = await post(
    "chat.send",
    {
      message: "What's in this photo?",
      images: [tinyPngImage],
    },
    sean,
  );
  assert.equal(reply.status, 200);
  assert.match(reply.body.text, /grocery list/i);
  assert.equal(reply.body.recipes, undefined);
  assert.equal(kitchen.draft.lastImageBytes, undefined);
  assertHelpful(reply.body.text);
});

test("chat riffs on a recipe, then stages a save for confirmation", async (t) => {
  const model = mockChatModel({
    doGenerate: [
      say(
        "Lemon pasta with spaghetti, lemon, and olive oil. Want more garlic?",
      ),
      call("saveRecipe", {
        title: "Lemon pasta",
        ingredients: lemonPastaDraft.ingredients,
        steps: lemonPastaDraft.steps,
        tags: lemonPastaDraft.tags,
      }),
      say("Here’s lemon pasta to keep. Confirm the card if it looks right."),
    ],
  });
  const { post, sean } = await signedIn(t, model, kitchenMocks());

  const riff = await post(
    "chat.send",
    {
      message:
        "Let's make lemon pasta with 8 oz spaghetti, 1 lemon, and 2 tbsp olive oil.",
    },
    sean,
  );
  assert.equal(riff.status, 200);
  assert.match(riff.body.text, /garlic/i);
  assert.equal(riff.body.preview, undefined);
  assertHelpful(riff.body.text);

  const previewed = await post(
    "chat.send",
    {
      message: "Save that recipe.",
      conversationId: riff.body.conversationId,
    },
    sean,
  );
  assert.equal(previewed.status, 200);
  assert.equal(previewed.body.preview.recipe.title, "Lemon pasta");
  assertHelpful(previewed.body.text);
  assert.equal(
    (await post("kitchen.listRecipes", {}, sean)).body.items.length,
    0,
  );

  const saved = await post(
    "chat.decide",
    { id: previewed.body.preview.id, confirm: true },
    sean,
  );
  assert.equal(saved.status, 200);
  assert.equal(
    (await post("kitchen.getRecipe", { title: "Lemon pasta" }, sean)).body
      .title,
    "Lemon pasta",
  );
});
