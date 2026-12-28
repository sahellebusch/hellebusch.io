import { ResourceConflictError } from "../../../../shared/ddd/domain-error";

export class ExpiredOrMissingPreviewError extends ResourceConflictError {
  readonly code = "expired_or_missing_preview";

  constructor() {
    super(
      "That preview expired or was replaced. Review your settings and try again.",
    );
  }
}
