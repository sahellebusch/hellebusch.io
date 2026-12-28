import {
  ResourceConflictError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";

export class HealthRuleViolationError extends ValidationError {
  readonly code = "health_rule_violation";
}

export class StaleHealthRevisionError extends ResourceConflictError {
  readonly code = "stale_health_revision";

  constructor() {
    super(
      "Your health schedule changed before confirmation. Review and try again.",
    );
  }
}
