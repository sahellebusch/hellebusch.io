import { Inject, Injectable } from "@nestjs/common";
import type { Input, Recipe } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { KitchenService } from "../../services/kitchen.service";

export class GetKitchenRecipeQuery extends Query<Recipe> {
  readonly input: Input<"getRecipe">;

  constructor(props: { input: Input<"getRecipe"> }) {
    super();
    this.input = props.input;
  }
}

@Injectable()
export class GetKitchenRecipeQueryHandler {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  execute(query: GetKitchenRecipeQuery): Promise<Recipe> {
    return this.kitchen.get(query.input);
  }
}
