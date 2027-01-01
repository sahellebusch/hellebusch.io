import {
  EntityNotFoundError,
  ResourceConflictError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";

export class ChoresRuleViolationError extends ValidationError {
  readonly code = "chores_rule_violation";
}

export class StaleChoresRevisionError extends ResourceConflictError {
  readonly code = "stale_chores_revision";

  constructor() {
    super("That chore changed. Reload and try again.");
  }
}

export class ChoreNotFoundError extends EntityNotFoundError {
  readonly code = "chore_not_found";

  constructor(message = "That chore was not found.") {
    super(message);
  }
}

export class TodoNotFoundError extends EntityNotFoundError {
  readonly code = "todo_not_found";

  constructor(message = "That to-do was not found.") {
    super(message);
  }
}
