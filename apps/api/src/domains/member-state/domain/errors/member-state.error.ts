import {
  ResourceConflictError,
  UnauthorizedDomainError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";

export class MemberSeatNotFoundError extends UnauthorizedDomainError {
  override readonly code = "member_seat_not_found";

  constructor(seat: number) {
    super("Unauthorized", { metadata: { seat } });
  }
}

export class StaleMemberRevisionError extends ResourceConflictError {
  override readonly code = "stale_member_revision";

  constructor() {
    super("Your settings changed. Ask again for a fresh preview.");
  }
}

export class ExpiredOrMissingPreviewError extends ResourceConflictError {
  override readonly code = "expired_or_missing_preview";

  constructor() {
    super("Preview expired or replaced. Ask again to review it.");
  }
}

export class MemberRuleViolationError extends ValidationError {
  override readonly code = "member_rule_violation";
}
