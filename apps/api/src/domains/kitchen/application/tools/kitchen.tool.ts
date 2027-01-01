import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import {
  kitchenOperations,
  type Input,
  type KitchenOperation,
} from "@house/contract";
import { chatInputSchema } from "../../../../shared/chat-input-schema";
import {
  ChatTool,
  chatToolImages,
  type ChatToolProvider,
  type ChatToolScope,
} from "../../../../shared/chat-tool.decorator";
import { KitchenService } from "../services/kitchen.service";
import { chatImportRecipeInput } from "./kitchen-import-schema";
import { chatSaveRecipeInput } from "./kitchen-save-schema";

const KITCHEN_TOOL_DESCRIPTIONS: Record<KitchenOperation, string> = {
  listRecipes:
    "List recipes in the household recipe book. Optional query filters by title or ingredient. This never writes.",
  getRecipe:
    "Open one saved household recipe by id or title. Use this when the person asks to see a recipe. This never writes.",
  searchRecipes:
    "Search the saved household recipe book for dinner ideas, ingredients, or dish names. Search the book before suggesting dinner. This never writes.",
  importRecipe:
    "Read a recipe from a pasted link, pasted recipe text, or an attached recipe photo and return a structured draft. Do not retype a photo. Call this with no image data when a photo is attached. This never saves. After import, riff if asked, then saveRecipe only when the person wants it kept.",
  saveRecipe:
    "Preview saving a new recipe or updating a saved one in the household recipe book. Include title, ingredients, and steps. Never invent amounts. If a photo is attached, it becomes the recipe photo. A preview is not a save.",
};

@ChatTool()
export class KitchenTool implements ChatToolProvider {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  buildToolSet(scope: ChatToolScope): ToolSet {
    const tools: ToolSet = Object.create(null);
    for (const operation of Object.keys(
      kitchenOperations,
    ) as KitchenOperation[]) {
      const schema = kitchenOperations[operation]["~orpc"];
      const inputSchema =
        operation === "importRecipe"
          ? chatImportRecipeInput
          : operation === "saveRecipe"
            ? chatSaveRecipeInput
            : schema.inputSchema!;
      tools[operation] = dynamicTool({
        description: KITCHEN_TOOL_DESCRIPTIONS[operation],
        inputSchema: chatInputSchema(inputSchema),
        execute: async (input) => {
          const parsed = inputSchema.parse(input);
          if (operation === "listRecipes") {
            return schema.outputSchema!.parse(
              await this.kitchen.list(parsed as Input<"listRecipes">),
            );
          }
          if (operation === "getRecipe") {
            return schema.outputSchema!.parse(
              await this.kitchen.get(parsed as Input<"getRecipe">),
            );
          }
          if (operation === "searchRecipes") {
            return schema.outputSchema!.parse(
              await this.kitchen.search(parsed as Input<"searchRecipes">),
            );
          }
          if (operation === "importRecipe") {
            const imported = parsed as Input<"importRecipe">;
            const image = chatToolImages(scope)[0];
            return schema.outputSchema!.parse(
              await this.kitchen.importRecipe({
                ...imported,
                ...(!imported.url && image ? { image } : {}),
              }),
            );
          }
          const image = chatToolImages(scope)[0];
          const preview = await this.kitchen.saveRecipe(
            { seat: scope.seat, key: scope.key },
            {
              ...(parsed as Input<"saveRecipe">),
              ...(image ? { photo: image } : {}),
            },
          );
          return schema.outputSchema!.parse(preview);
        },
      });
    }
    return tools;
  }
}
