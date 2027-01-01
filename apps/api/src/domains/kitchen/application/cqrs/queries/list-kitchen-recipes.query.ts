import { Inject, Injectable } from "@nestjs/common";
import type { Input, RecipeSummary } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { KitchenService } from "../../services/kitchen.service";

export class ListKitchenRecipesQuery extends Query<{
  items: RecipeSummary[];
  nextCursor?: string;
}> {
  readonly input: Input<"listRecipes">;

  constructor(props: { input: Input<"listRecipes"> }) {
    super();
    this.input = props.input;
  }
}

@Injectable()
export class ListKitchenRecipesQueryHandler {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  execute(query: ListKitchenRecipesQuery) {
    return this.kitchen.list(query.input);
  }
}
