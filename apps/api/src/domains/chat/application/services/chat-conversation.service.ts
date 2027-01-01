import { Inject, Injectable } from "@nestjs/common";
import type {
  ChatConversation,
  ChatConversationPage,
  ChatConversationSummary,
  ChatImage,
  RecipeCard,
  Reply,
} from "@house/contract";
import type { Session } from "../../../identity/domain/entities/session.entity";
import {
  ChatConversationAggregate,
  type ChatTurnDraft,
} from "../../domain/aggregates/chat-conversation.aggregate";
import { ChatConversationNotFoundError } from "../../domain/errors/chat.error";
import { ChatTranscriptRepositoryPort } from "../../domain/ports/chat-transcript-repository.port";
import type { ChatTurnActivityRecord } from "../../domain/types/chat-transcript.types";
import {
  toConversationContract,
  toConversationPageContract,
  toConversationSummaryFromAggregate,
} from "../mappers/chat-conversation.mapper";

@Injectable()
export class ChatConversationService {
  constructor(
    @Inject(ChatTranscriptRepositoryPort)
    private readonly transcripts: ChatTranscriptRepositoryPort,
  ) {}

  async list(
    session: Session,
    input: { cursor?: string; limit?: number },
  ): Promise<ChatConversationPage> {
    const page = await this.transcripts.findMany({
      where: { seat: session.seat },
      cursor: input.cursor,
      limit: input.limit,
    });
    return toConversationPageContract(page);
  }

  async get(session: Session, id: string): Promise<ChatConversation> {
    return toConversationContract(await this.requireOwned(session.seat, id));
  }

  async rename(
    session: Session,
    id: string,
    title: string,
  ): Promise<ChatConversationSummary> {
    const conversation = await this.requireOwned(session.seat, id);
    const renamed = conversation.rename(title);
    await this.transcripts.save(renamed);
    return toConversationSummaryFromAggregate(renamed);
  }

  async open(
    session: Session,
    conversationId: string | undefined,
    title: string,
  ): Promise<ChatConversationAggregate> {
    if (!conversationId) {
      return ChatConversationAggregate.start({
        seat: session.seat,
        title,
        now: new Date().toISOString(),
      });
    }
    return this.requireOwned(session.seat, conversationId);
  }

  async appendReply(
    conversation: ChatConversationAggregate,
    question: string,
    reply: Omit<Reply, "conversationId" | "turnId">,
    activity?: ChatTurnActivityRecord,
    images?: readonly ChatImage[],
  ): Promise<Reply> {
    const next = conversation.appendTurn(
      this.toDraft(question, reply, activity, images),
      new Date().toISOString(),
    );
    await this.transcripts.save(next);
    const turn = next.turns.at(-1);
    if (!turn) {
      throw new ChatConversationNotFoundError();
    }
    return {
      ...reply,
      conversationId: next.id,
      turnId: turn.id,
    };
  }

  async recordPreviewOutcome(
    seat: number,
    previewId: string,
    outcome: string,
  ): Promise<void> {
    const conversation = await this.transcripts.findOne({
      where: { seatPreview: { seat, previewId } },
    });
    if (!conversation) return;
    await this.transcripts.save(
      conversation.recordOutcome(previewId, outcome, new Date().toISOString()),
    );
  }

  private async requireOwned(
    seat: number,
    id: string,
  ): Promise<ChatConversationAggregate> {
    const conversation = await this.transcripts.findOne({ where: { id } });
    if (!conversation || conversation.seat !== seat) {
      throw new ChatConversationNotFoundError();
    }
    return conversation;
  }

  private toDraft(
    question: string,
    reply: Omit<Reply, "conversationId" | "turnId">,
    activity?: ChatTurnActivityRecord,
    images?: readonly ChatImage[],
  ): ChatTurnDraft {
    return {
      question,
      ...(images?.length ? { images } : {}),
      text: reply.text,
      ...(reply.preview ? { preview: reply.preview } : {}),
      ...(reply.settings ? { settings: reply.settings } : {}),
      ...(reply.recipes
        ? { recipes: reply.recipes.map(stripRecipePhoto) }
        : {}),
      ...(reply.sources ? { sources: reply.sources } : {}),
      ...(activity ? { activity } : {}),
    };
  }
}

function stripRecipePhoto(recipe: RecipeCard): RecipeCard {
  const { photo: _photo, ...rest } = recipe;
  return rest;
}
