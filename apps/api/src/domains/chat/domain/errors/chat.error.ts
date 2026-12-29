import { ExternalServiceError } from "../../../../shared/ddd/domain-error";

export class ChatSearchError extends ExternalServiceError {
  readonly code = "chat_search_failed";

  constructor(cause: unknown) {
    super("Web search is unavailable.", { cause });
  }
}
