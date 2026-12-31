import {
  EntityNotFoundError,
  ExternalServiceError,
  ResourceConflictError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";

export class WorkoutRuleViolationError extends ValidationError {
  readonly code = "workout_rule_violation";
}

export class StaleWorkoutRevisionError extends ResourceConflictError {
  readonly code = "stale_workout_revision";

  constructor() {
    super(
      "Your workout records changed before confirmation. Review and try again.",
    );
  }
}

export class WorkoutNotFoundError extends EntityNotFoundError {
  readonly code = "workout_not_found";

  constructor(message = "That workout record was not found.") {
    super(message);
  }
}

export class WorkoutSuggestionFailedError extends ExternalServiceError {
  readonly code = "workout_suggestion_failed";

  constructor(
    message = "Workout suggestions need the XAI_API_KEY secret. Nothing was started.",
    cause?: unknown,
  ) {
    super(message, cause !== undefined ? { cause } : undefined);
  }
}
