import type {
  ChatConversation,
  ChatConversationPage,
  ChatConversationSummary,
  ChatTranscriptTurn,
} from "@house/contract";
import type { ChatConversationAggregate } from "../../domain/aggregates/chat-conversation.aggregate";
import type {
  ChatConversationPageRecord,
  ChatConversationSummaryRecord,
  ChatTranscriptTurnRecord,
} from "../../domain/types/chat-transcript.types";

export function toConversationSummaryContract(
  record: ChatConversationSummaryRecord,
): ChatConversationSummary {
  return {
    id: record.id,
    title: record.title,
    updatedAt: record.updatedAt,
  };
}

export function toConversationPageContract(
  page: ChatConversationPageRecord,
): ChatConversationPage {
  return {
    items: page.items.map(toConversationSummaryContract),
    ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
  };
}

export function toTranscriptTurnContract(
  turn: ChatTranscriptTurnRecord,
): ChatTranscriptTurn {
  return {
    id: turn.id,
    question: turn.question,
    ...(turn.images?.length ? { images: [...turn.images] } : {}),
    text: turn.text,
    ...(turn.preview ? { preview: turn.preview } : {}),
    ...(turn.settings ? { settings: turn.settings } : {}),
    ...(turn.recipes ? { recipes: turn.recipes } : {}),
    ...(turn.sources ? { sources: turn.sources } : {}),
    ...(turn.activity ? { activity: turn.activity } : {}),
    ...(turn.outcome ? { outcome: turn.outcome } : {}),
  };
}

export function toConversationContract(
  conversation: ChatConversationAggregate,
): ChatConversation {
  return {
    id: conversation.id,
    title: conversation.title,
    updatedAt: conversation.updatedAt,
    turns: conversation.turns.map(toTranscriptTurnContract),
  };
}

export function toConversationSummaryFromAggregate(
  conversation: ChatConversationAggregate,
): ChatConversationSummary {
  return {
    id: conversation.id,
    title: conversation.title,
    updatedAt: conversation.updatedAt,
  };
}
