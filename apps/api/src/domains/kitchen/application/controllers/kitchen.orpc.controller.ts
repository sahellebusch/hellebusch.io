import { Controller, Inject } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { KitchenService } from "../services/kitchen.service";

@Controller()
export class KitchenOrpcController {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  @Implement(contract.listRecipes)
  listRecipes(@MemberSession() _session: Session) {
    return implement(contract.listRecipes).handler(({ input }) =>
      this.kitchen.list(input),
    );
  }

  @Implement(contract.getRecipe)
  getRecipe(@MemberSession() _session: Session) {
    return implement(contract.getRecipe).handler(({ input }) =>
      this.kitchen.get(input, { includePhoto: true }),
    );
  }

  @Implement(contract.searchRecipes)
  searchRecipes(@MemberSession() _session: Session) {
    return implement(contract.searchRecipes).handler(({ input }) =>
      this.kitchen.search(input),
    );
  }

  @Implement(contract.importRecipe)
  importRecipe(@MemberSession() _session: Session) {
    return implement(contract.importRecipe).handler(({ input }) =>
      this.kitchen.importRecipe(input),
    );
  }

  @Implement(contract.saveRecipe)
  saveRecipe(@MemberSession() session: Session) {
    return implement(contract.saveRecipe).handler(({ input }) =>
      this.kitchen.saveFromSession(session, input),
    );
  }

  @Implement(contract.getRecipePhoto)
  getRecipePhoto(@MemberSession() _session: Session) {
    return implement(contract.getRecipePhoto).handler(({ input }) =>
      this.kitchen.getPhoto(input),
    );
  }
}
