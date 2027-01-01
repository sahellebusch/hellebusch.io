import {
  EntityNotFoundError,
  ResourceConflictError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";

export class KitchenRuleViolationError extends ValidationError {
  readonly code = "kitchen_rule_violation";
}

export class StaleKitchenRevisionError extends ResourceConflictError {
  readonly code = "stale_kitchen_revision";

  constructor() {
    super("That recipe changed before confirmation. Review and try again.");
  }
}

export class KitchenRecipeNotFoundError extends EntityNotFoundError {
  readonly code = "kitchen_recipe_not_found";

  constructor(message = "That recipe was not found.") {
    super(message);
  }
}

export class KitchenImportFailedError extends ValidationError {
  readonly code = "kitchen_import_failed";

  constructor(message?: string, cause?: unknown) {
    super(
      message ??
        "Could not read that recipe. Paste the recipe text, a photo, or try another link.",
      cause !== undefined ? { cause } : undefined,
    );
  }
}
