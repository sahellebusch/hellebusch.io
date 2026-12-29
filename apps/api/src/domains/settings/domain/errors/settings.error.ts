import {
  EntityNotFoundError,
  ExternalServiceError,
  ResourceConflictError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";

export class SettingsRuleViolationError extends ValidationError {
  readonly code = "settings_rule_violation";
}

export class StaleSettingsRevisionError extends ResourceConflictError {
  readonly code = "stale_settings_revision";

  constructor() {
    super("Your settings changed before confirmation. Review and try again.");
  }
}

export class MemberSeatNotFoundError extends EntityNotFoundError {
  readonly code = "member_seat_not_found";

  constructor(seat: number) {
    super("Unknown household member.", { metadata: { seat } });
  }
}

export class PushDeliveryError extends ExternalServiceError {
  readonly code = "push_delivery_failed";

  constructor(cause: unknown) {
    super("The notification could not be sent.", { cause });
  }
}
