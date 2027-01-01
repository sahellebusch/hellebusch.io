import type {
  RecipeDraftRecord,
  RecipeIngredientRecord,
} from "../types/kitchen.types";

type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export class RecipeDocumentDomainService {
  extractJsonLdRecipe(html: string): RecipeDraftRecord | null {
    for (const block of html.matchAll(
      /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      const parsed = this.parseJson(block[1] ?? "");
      const recipe = this.findRecipe(parsed);
      if (recipe) return recipe;
    }
    return null;
  }

  extractVisibleText(html: string): string {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 20_000);
  }

  private parseJson(raw: string): JsonValue | null {
    try {
      return JSON.parse(raw) as JsonValue;
    } catch {
      return null;
    }
  }

  private findRecipe(value: JsonValue | null): RecipeDraftRecord | null {
    if (!value) return null;
    if (Array.isArray(value)) {
      for (const item of value) {
        const recipe = this.findRecipe(item);
        if (recipe) return recipe;
      }
      return null;
    }
    if (typeof value !== "object") return null;
    const record = value as { [key: string]: JsonValue };
    if (record["@graph"]) {
      const nested = this.findRecipe(record["@graph"]);
      if (nested) return nested;
    }
    if (this.isRecipeType(record["@type"])) {
      return this.fromJsonLd(record);
    }
    return null;
  }

  private isRecipeType(value: JsonValue | undefined): boolean {
    if (typeof value === "string") return value.toLowerCase() === "recipe";
    if (Array.isArray(value)) {
      return value.some(
        (item) => typeof item === "string" && item.toLowerCase() === "recipe",
      );
    }
    return false;
  }

  private fromJsonLd(record: {
    [key: string]: JsonValue;
  }): RecipeDraftRecord | null {
    const title = this.asText(record.name);
    const ingredients = this.asIngredients(record.recipeIngredient);
    const steps = this.asSteps(record.recipeInstructions);
    if (!title || ingredients.length === 0 || steps.length === 0) return null;
    const sourceUrl =
      this.asUrl(record.url) ?? this.asUrl(record.mainEntityOfPage);
    return {
      title: title.slice(0, 80),
      ...(this.asText(record.description)
        ? { summary: this.asText(record.description)!.slice(0, 400) }
        : {}),
      ...(this.asServings(record.recipeYield)
        ? { servings: this.asServings(record.recipeYield) }
        : {}),
      ...(this.asMinutes(record.prepTime)
        ? { prepMinutes: this.asMinutes(record.prepTime) }
        : {}),
      ...(this.asMinutes(record.cookTime)
        ? { cookMinutes: this.asMinutes(record.cookTime) }
        : {}),
      ingredients,
      steps,
      ...(this.asTags(record.recipeCategory, record.keywords).length
        ? { tags: this.asTags(record.recipeCategory, record.keywords) }
        : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
    };
  }

  private asText(value: JsonValue | undefined): string | undefined {
    if (typeof value === "string") {
      const text = value.trim();
      return text || undefined;
    }
    if (typeof value === "number") return String(value);
    if (Array.isArray(value)) return this.asText(value[0]);
    if (value && typeof value === "object" && "name" in value) {
      return this.asText(value.name);
    }
    return undefined;
  }

  private asUrl(value: JsonValue | undefined): string | undefined {
    const text = this.asText(value);
    if (!text) return undefined;
    try {
      return new URL(text).toString();
    } catch {
      return undefined;
    }
  }

  private asServings(value: JsonValue | undefined): number | undefined {
    const text = this.asText(value);
    if (!text) return undefined;
    const match = text.match(/\d+/);
    if (!match) return undefined;
    const servings = Number(match[0]);
    return servings >= 1 && servings <= 48 ? servings : undefined;
  }

  private asMinutes(value: JsonValue | undefined): number | undefined {
    const text = this.asText(value);
    if (!text) return undefined;
    const iso = text.match(
      /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i,
    );
    if (iso) {
      const days = Number(iso[1] ?? 0);
      const hours = Number(iso[2] ?? 0);
      const minutes = Number(iso[3] ?? 0);
      const total = days * 1440 + hours * 60 + minutes;
      return total >= 0 && total <= 1440 ? total : undefined;
    }
    const numeric = text.match(/\d+/);
    if (!numeric) return undefined;
    const minutes = Number(numeric[0]);
    return minutes >= 0 && minutes <= 1440 ? minutes : undefined;
  }

  private asIngredients(
    value: JsonValue | undefined,
  ): RecipeIngredientRecord[] {
    const items = Array.isArray(value) ? value : value ? [value] : [];
    return items
      .map((item) => this.asText(item))
      .filter((item): item is string => Boolean(item))
      .slice(0, 40)
      .map((item) => ({ item: item.slice(0, 80) }));
  }

  private asSteps(value: JsonValue | undefined): string[] {
    if (!value) return [];
    if (typeof value === "string") {
      return value
        .split(/\n+/)
        .map((step) => step.trim())
        .filter(Boolean)
        .slice(0, 40)
        .map((step) => step.slice(0, 500));
    }
    if (Array.isArray(value)) {
      return value.flatMap((item) => this.asSteps(item)).slice(0, 40);
    }
    if (typeof value === "object") {
      const record = value as { [key: string]: JsonValue };
      if (record.itemListElement) return this.asSteps(record.itemListElement);
      const text = this.asText(record.text) ?? this.asText(record.name);
      return text ? [text.slice(0, 500)] : [];
    }
    return [];
  }

  private asTags(...values: Array<JsonValue | undefined>): string[] {
    const tags = values.flatMap((value) => {
      if (!value) return [];
      if (typeof value === "string") {
        return value.split(",").map((tag) => tag.trim());
      }
      if (Array.isArray(value)) {
        return value.flatMap((item) => this.asText(item) ?? []);
      }
      return this.asText(value) ? [this.asText(value)!] : [];
    });
    return [
      ...new Set(tags.filter(Boolean).map((tag) => tag.slice(0, 32))),
    ].slice(0, 12);
  }
}
