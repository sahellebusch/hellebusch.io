import { Module, type DynamicModule } from "@nestjs/common";
import { PreviewsModule } from "../previews/previews.module";
import { KitchenOrpcController } from "./application/controllers/kitchen.orpc.controller";
import { ApplyKitchenPreviewCommandHandler } from "./application/cqrs/commands/apply-kitchen-preview.command";
import { StageKitchenPreviewCommandHandler } from "./application/cqrs/commands/stage-kitchen-preview.command";
import { GetKitchenRecipeQueryHandler } from "./application/cqrs/queries/get-kitchen-recipe.query";
import { ImportKitchenRecipeQueryHandler } from "./application/cqrs/queries/import-kitchen-recipe.query";
import { ListKitchenRecipesQueryHandler } from "./application/cqrs/queries/list-kitchen-recipes.query";
import { SearchKitchenRecipesQueryHandler } from "./application/cqrs/queries/search-kitchen-recipes.query";
import { KitchenService } from "./application/services/kitchen.service";
import { KitchenTool } from "./application/tools/kitchen.tool";
import { KitchenRecipeRepositoryPort } from "./domain/ports/kitchen-recipe-repository.port";
import { RecipeDraftPort } from "./domain/ports/recipe-draft.port";
import { RecipeSourcePort } from "./domain/ports/recipe-source.port";
import { RecipeDocumentDomainService } from "./domain/services/recipe-document.service";
import { DrizzleKitchenRecipeAdapter } from "./infra/adapters/drizzle-kitchen-recipe.adapter";
import { HttpRecipeSourceAdapter } from "./infra/adapters/http-recipe-source.adapter";
import { XaiRecipeDraftAdapter } from "./infra/adapters/xai-recipe-draft.adapter";

export type KitchenRuntimePorts = {
  source?: RecipeSourcePort;
  draft?: RecipeDraftPort;
};

const kitchenCoreProviders = [
  RecipeDocumentDomainService,
  {
    provide: KitchenRecipeRepositoryPort,
    useClass: DrizzleKitchenRecipeAdapter,
  },
  KitchenService,
  KitchenTool,
  StageKitchenPreviewCommandHandler,
  ApplyKitchenPreviewCommandHandler,
  GetKitchenRecipeQueryHandler,
  ListKitchenRecipesQueryHandler,
  SearchKitchenRecipesQueryHandler,
  ImportKitchenRecipeQueryHandler,
];

const kitchenExports = [
  StageKitchenPreviewCommandHandler,
  ApplyKitchenPreviewCommandHandler,
  GetKitchenRecipeQueryHandler,
  ListKitchenRecipesQueryHandler,
  SearchKitchenRecipesQueryHandler,
  ImportKitchenRecipeQueryHandler,
];

@Module({
  imports: [PreviewsModule],
  controllers: [KitchenOrpcController],
  providers: [
    ...kitchenCoreProviders,
    { provide: RecipeSourcePort, useClass: HttpRecipeSourceAdapter },
    { provide: RecipeDraftPort, useClass: XaiRecipeDraftAdapter },
  ],
  exports: kitchenExports,
})
export class KitchenModule {}

export function registerKitchenModule(
  ports?: KitchenRuntimePorts,
): DynamicModule {
  return {
    module: KitchenModule,
    imports: [PreviewsModule],
    controllers: [KitchenOrpcController],
    providers: [
      ...kitchenCoreProviders,
      {
        provide: RecipeSourcePort,
        useValue: ports?.source ?? new HttpRecipeSourceAdapter(),
      },
      {
        provide: RecipeDraftPort,
        useValue: ports?.draft ?? new XaiRecipeDraftAdapter(),
      },
    ],
    exports: kitchenExports,
  };
}
