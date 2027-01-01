import { saveRecipeInput } from "@house/contract";

// Chat never sends photo bytes through tool arguments. The current turn image
// stays on the server and is attached when saveRecipe is called.
export const chatSaveRecipeInput = saveRecipeInput.omit({
  photo: true,
  clearPhoto: true,
});
