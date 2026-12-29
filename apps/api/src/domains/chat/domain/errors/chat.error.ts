import {
  EntityNotFoundError,
  ExternalServiceError,
  ValidationError,
} from "../../../../shared/ddd/domain-error";

export class ChatRuleViolationError extends ValidationError {
  readonly code = "chat_rule_violation";
}

export class ChatConversationNotFoundError extends EntityNotFoundError {
  readonly code = "chat_conversation_not_found";

  constructor() {
    super("That chat is unavailable.");
  }
}

export class ChatStreamIncompleteError extends ExternalServiceError {
  readonly code = "chat_stream_incomplete";

  constructor() {
    super("Chat stream ended without a reply.");
  }
}
