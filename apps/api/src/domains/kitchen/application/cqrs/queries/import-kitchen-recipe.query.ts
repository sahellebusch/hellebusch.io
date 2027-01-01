import { Inject, Injectable } from "@nestjs/common";
import type { Input, RecipeCard } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { KitchenService } from "../../services/kitchen.service";

export class ImportKitchenRecipeQuery extends Query<RecipeCard> {
  readonly input: Input<"importRecipe">;

  constructor(props: { input: Input<"importRecipe"> }) {
    super();
    this.input = props.input;
  }
}

@Injectable()
export class ImportKitchenRecipeQueryHandler {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  execute(query: ImportKitchenRecipeQuery): Promise<RecipeCard> {
    return this.kitchen.importRecipe(query.input);
  }
}
