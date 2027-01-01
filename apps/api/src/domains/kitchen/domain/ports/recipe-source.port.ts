export type RecipeSourcePage = {
  readonly url: string;
  readonly title?: string;
  readonly html: string;
};

export abstract class RecipeSourcePort {
  abstract fetch(url: string): Promise<RecipeSourcePage>;
}
