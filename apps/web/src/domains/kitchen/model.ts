export const kitchenKeys = {
  recipes: (sessionKey: string, query = "") =>
    ["kitchen", "recipes", sessionKey, query] as const,
  recipe: (sessionKey: string, id: string) =>
    ["kitchen", "recipe", sessionKey, id] as const,
  photo: (sessionKey: string, id: string) =>
    ["kitchen", "photo", sessionKey, id] as const,
};
