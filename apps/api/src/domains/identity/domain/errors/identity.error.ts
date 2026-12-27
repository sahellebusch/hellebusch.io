import {
  DomainInvariantViolationError,
  RateLimitExceededError,
  UnauthorizedDomainError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";
import { household } from "../contracts/household-roster";

export class HouseholdAlreadyConfiguredError extends UnauthorizedDomainError {
  override readonly code = "household_already_configured";

  constructor() {
    super("Household passwords already configured.");
  }
}

export class PartialHouseholdStateError extends DomainInvariantViolationError {
  override readonly code = "partial_household_state";

  constructor(count: number) {
    super(
      `Household database is partially provisioned (${count} of ${household.length} seats present).`,
      { metadata: { count, expected: household.length } },
    );
  }
}

export class DuplicateHouseholdPasswordError extends ValidationError {
  override readonly code = "duplicate_household_password";

  constructor() {
    super("Use a different password for each person.");
  }
}

export class InvalidSetupTokenError extends UnauthorizedDomainError {
  override readonly code = "invalid_setup_token";

  constructor() {
    super("Unauthorized");
  }
}

export class InvalidCredentialsError extends UnauthorizedDomainError {
  override readonly code = "invalid_credentials";

  constructor() {
    super("Unauthorized");
  }
}

export class HouseholdRateLimitError extends RateLimitExceededError {
  override readonly code = "household_rate_limit_exceeded";

  constructor() {
    super("Too many requests");
  }
}
