import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { ChatConversationAggregate } from "../aggregates/chat-conversation.aggregate";
import type { ChatConversationPageRecord } from "../types/chat-transcript.types";

export type ChatConversationWhereUnique = WhereUnique<{
  id: string;
  seatPreview: {
    seat: number;
    previewId: string;
  };
}>;

export type ChatConversationWhere = Where<{
  seat: number;
}>;

export type FindOneChatConversationOptions = {
  where: ChatConversationWhereUnique;
};

export type FindManyChatConversationsOptions = {
  where: ChatConversationWhere;
  cursor?: string;
  limit?: number;
};

export abstract class ChatTranscriptRepositoryPort {
  abstract findOne(
    options: FindOneChatConversationOptions,
  ): Promise<ChatConversationAggregate | null>;
  abstract findMany(
    options: FindManyChatConversationsOptions,
  ): Promise<ChatConversationPageRecord>;
  abstract save(aggregate: ChatConversationAggregate): Promise<void>;
}
