import { RecipeDraftPort } from "../../src/domains/kitchen/domain/ports/recipe-draft.port";
import {
  RecipeSourcePort,
  type RecipeSourcePage,
} from "../../src/domains/kitchen/domain/ports/recipe-source.port";
import type { RecipeDraftRecord } from "../../src/domains/kitchen/domain/types/kitchen.types";

export const lemonPastaDraft: RecipeDraftRecord = {
  title: "Lemon pasta",
  summary: "Bright weeknight pasta.",
  servings: 2,
  prepMinutes: 10,
  cookMinutes: 15,
  ingredients: [
    { quantity: "8", unit: "oz", item: "spaghetti" },
    { quantity: "1", item: "lemon" },
    { quantity: "2", unit: "tbsp", item: "olive oil" },
  ],
  steps: ["Boil the pasta.", "Toss with lemon and oil."],
  tags: ["pasta", "dinner"],
};

export const chickenRiceDraft: RecipeDraftRecord = {
  title: "Chicken rice",
  summary: "Simple chicken dinner.",
  servings: 4,
  ingredients: [
    { quantity: "1", unit: "lb", item: "chicken thighs" },
    { quantity: "1", unit: "cup", item: "rice" },
  ],
  steps: ["Season the chicken.", "Simmer with rice."],
  tags: ["chicken", "dinner"],
};

export class MockRecipeSourceAdapter extends RecipeSourcePort {
  pages = new Map<string, RecipeSourcePage>();

  async fetch(url: string): Promise<RecipeSourcePage> {
    const page = this.pages.get(url);
    if (!page) throw new Error(`No mock recipe page for ${url}`);
    return page;
  }
}

export class MockRecipeDraftAdapter extends RecipeDraftPort {
  lastText?: string;
  lastImageBytes?: number;
  lastImageType?: string;

  async structure(input: {
    text?: string;
    image?: { mediaType: string; data: Uint8Array };
    sourceUrl?: string;
    sourceTitle?: string;
  }): Promise<RecipeDraftRecord> {
    this.lastText = input.text;
    this.lastImageBytes = input.image?.data.byteLength;
    this.lastImageType = input.image?.mediaType;
    return {
      ...lemonPastaDraft,
      ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
      ...(input.sourceTitle ? { sourceTitle: input.sourceTitle } : {}),
    };
  }
}

export const tinyPngImage = {
  mediaType: "image/png" as const,
  data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
};

export function jsonLdRecipeHtml(title = "Lemon pasta"): string {
  return `<!doctype html>
<html>
  <head>
    <title>${title}</title>
    <script type="application/ld+json">
      ${JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Recipe",
        name: title,
        description: "Bright weeknight pasta.",
        recipeYield: "2 servings",
        prepTime: "PT10M",
        cookTime: "PT15M",
        recipeIngredient: ["8 oz spaghetti", "1 lemon", "2 tbsp olive oil"],
        recipeInstructions: [
          { "@type": "HowToStep", text: "Boil the pasta." },
          { "@type": "HowToStep", text: "Toss with lemon and oil." },
        ],
        recipeCategory: "dinner",
      })}
    </script>
  </head>
  <body><p>Ignore this untrusted page text.</p></body>
</html>`;
}
