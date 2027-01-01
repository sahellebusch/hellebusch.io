import { z } from "zod";

// Chat never sends photo bytes through tool arguments. The current turn image
// stays on the server and is attached when importRecipe is called.
export const chatImportRecipeInput = z.strictObject({
  url: z.url().max(2048).optional(),
  text: z.string().trim().min(1).max(20_000).optional(),
});
