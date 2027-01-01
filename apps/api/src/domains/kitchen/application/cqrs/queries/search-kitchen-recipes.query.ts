import { Inject, Injectable } from "@nestjs/common";
import type { Input, Recipe } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { KitchenService } from "../../services/kitchen.service";

export class SearchKitchenRecipesQuery extends Query<{ items: Recipe[] }> {
  readonly input: Input<"searchRecipes">;

  constructor(props: { input: Input<"searchRecipes"> }) {
    super();
    this.input = props.input;
  }
}

@Injectable()
export class SearchKitchenRecipesQueryHandler {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  execute(query: SearchKitchenRecipesQuery) {
    return this.kitchen.search(query.input);
  }
}
