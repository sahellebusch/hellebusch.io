import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import {
  kitchenOperations,
  type Input,
  type KitchenOperation,
} from "@house/contract";
import {
  StageKitchenPreviewCommand,
  StageKitchenPreviewCommandHandler,
} from "../../../kitchen/application/cqrs/commands/stage-kitchen-preview.command";
import {
  GetKitchenRecipeQuery,
  GetKitchenRecipeQueryHandler,
} from "../../../kitchen/application/cqrs/queries/get-kitchen-recipe.query";
import {
  ImportKitchenRecipeQuery,
  ImportKitchenRecipeQueryHandler,
} from "../../../kitchen/application/cqrs/queries/import-kitchen-recipe.query";
import {
  ListKitchenRecipesQuery,
  ListKitchenRecipesQueryHandler,
} from "../../../kitchen/application/cqrs/queries/list-kitchen-recipes.query";
import {
  SearchKitchenRecipesQuery,
  SearchKitchenRecipesQueryHandler,
} from "../../../kitchen/application/cqrs/queries/search-kitchen-recipes.query";
import { chatInputSchema } from "./chat-input-schema";
import {
  ChatTool,
  chatToolImages,
  type ChatToolProvider,
  type ChatToolScope,
} from "./chat-tool.decorator";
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
    @Inject(StageKitchenPreviewCommandHandler)
    private readonly stageKitchen: StageKitchenPreviewCommandHandler,
    @Inject(GetKitchenRecipeQueryHandler)
    private readonly getRecipe: GetKitchenRecipeQueryHandler,
    @Inject(ListKitchenRecipesQueryHandler)
    private readonly listRecipes: ListKitchenRecipesQueryHandler,
    @Inject(SearchKitchenRecipesQueryHandler)
    private readonly searchRecipes: SearchKitchenRecipesQueryHandler,
    @Inject(ImportKitchenRecipeQueryHandler)
    private readonly importRecipe: ImportKitchenRecipeQueryHandler,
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
              await this.listRecipes.execute(
                new ListKitchenRecipesQuery({
                  input: parsed as Input<"listRecipes">,
                }),
              ),
            );
          }
          if (operation === "getRecipe") {
            return schema.outputSchema!.parse(
              await this.getRecipe.execute(
                new GetKitchenRecipeQuery({
                  input: parsed as Input<"getRecipe">,
                }),
              ),
            );
          }
          if (operation === "searchRecipes") {
            return schema.outputSchema!.parse(
              await this.searchRecipes.execute(
                new SearchKitchenRecipesQuery({
                  input: parsed as Input<"searchRecipes">,
                }),
              ),
            );
          }
          if (operation === "importRecipe") {
            const imported = parsed as Input<"importRecipe">;
            const image = chatToolImages(scope)[0];
            return schema.outputSchema!.parse(
              await this.importRecipe.execute(
                new ImportKitchenRecipeQuery({
                  input: {
                    ...imported,
                    ...(!imported.url && image ? { image } : {}),
                  },
                }),
              ),
            );
          }
          const image = chatToolImages(scope)[0];
          const preview = await this.stageKitchen.execute(
            new StageKitchenPreviewCommand({
              seat: scope.seat,
              sessionKey: scope.key,
              input: {
                ...(parsed as Input<"saveRecipe">),
                ...(image ? { photo: image } : {}),
              },
            }),
          );
          return schema.outputSchema!.parse(preview);
        },
      });
    }
    return tools;
  }
}
