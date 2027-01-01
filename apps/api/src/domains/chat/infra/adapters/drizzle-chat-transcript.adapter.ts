import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  desc,
  eq,
  lt,
  or,
  sql,
  type InferSelectModel,
  type SQL,
} from "drizzle-orm";
import { chatConversations, chatTurns } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { ChatConversationAggregate } from "../../domain/aggregates/chat-conversation.aggregate";
import {
  ChatTranscriptRepositoryPort,
  type FindManyChatConversationsOptions,
  type FindOneChatConversationOptions,
} from "../../domain/ports/chat-transcript-repository.port";
import type {
  ChatConversationPageRecord,
  ChatTranscriptTurnRecord,
} from "../../domain/types/chat-transcript.types";

type ConversationRow = InferSelectModel<typeof chatConversations>;
type TurnRow = InferSelectModel<typeof chatTurns>;

@Injectable()
export class DrizzleChatTranscriptAdapter extends ChatTranscriptRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOneChatConversationOptions): Promise<ChatConversationAggregate | null> {
    if (where.id) {
      const [record] = await this.database.db
        .select()
        .from(chatConversations)
        .where(eq(chatConversations.id, where.id))
        .limit(1);
      return record
        ? this.toDomain(record, await this.loadTurns(record.id))
        : null;
    }

    const preview = where.seatPreview;
    if (!preview) return null;
    const [turn] = await this.database.db
      .select({ conversationId: chatTurns.conversationId })
      .from(chatTurns)
      .where(
        and(
          eq(chatTurns.seat, preview.seat),
          sql`${chatTurns.preview} ->> 'id' = ${preview.previewId}`,
        ),
      )
      .limit(1);
    if (!turn) return null;
    return this.findOne({ where: { id: turn.conversationId } });
  }

  async findMany({
    where,
    cursor,
    limit: requestedLimit,
  }: FindManyChatConversationsOptions): Promise<ChatConversationPageRecord> {
    const limit = requestedLimit ?? 40;
    const conditions: SQL[] = [];
    if (where.seat !== undefined) {
      conditions.push(eq(chatConversations.seat, where.seat));
    }
    if (cursor) {
      const [updatedAt, seqText] = cursor.split("|");
      const seq = Number(seqText);
      if (updatedAt && Number.isInteger(seq) && seq > 0) {
        conditions.push(
          or(
            lt(chatConversations.updatedAt, updatedAt),
            and(
              eq(chatConversations.updatedAt, updatedAt),
              lt(chatConversations.seq, seq),
            ),
          )!,
        );
      }
    }

    const rows = await this.database.db
      .select()
      .from(chatConversations)
      .where(and(...conditions))
      .orderBy(desc(chatConversations.updatedAt), desc(chatConversations.seq))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows.at(-1);
    return {
      items: pageRows.map((row) => ({
        id: row.id,
        seat: row.seat,
        title: row.title,
        updatedAt: row.updatedAt,
        seq: row.seq,
      })),
      ...(hasMore && last
        ? { nextCursor: `${last.updatedAt}|${last.seq}` }
        : {}),
    };
  }

  async save(aggregate: ChatConversationAggregate): Promise<void> {
    const conversation = this.toRecord(aggregate);
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(chatConversations)
        .values(conversation)
        .onConflictDoUpdate({
          target: chatConversations.id,
          set: {
            title: conversation.title,
            updatedAt: conversation.updatedAt,
          },
        });

      for (const turn of aggregate.turns) {
        const record = this.toTurnRecord(aggregate, turn);
        await tx
          .insert(chatTurns)
          .values(record)
          .onConflictDoUpdate({
            target: chatTurns.id,
            set: {
              outcome: record.outcome,
            },
          });
      }
    });
  }

  private async loadTurns(conversationId: string): Promise<TurnRow[]> {
    return this.database.db
      .select()
      .from(chatTurns)
      .where(eq(chatTurns.conversationId, conversationId))
      .orderBy(asc(chatTurns.seq));
  }

  private toDomain(
    record: ConversationRow,
    turns: TurnRow[],
  ): ChatConversationAggregate {
    return ChatConversationAggregate.create({
      id: record.id,
      seat: record.seat,
      title: record.title,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      turns: turns.map((turn) => this.toTurnDomain(turn)),
    });
  }

  private toRecord(aggregate: ChatConversationAggregate) {
    return {
      id: aggregate.id,
      seat: aggregate.seat,
      title: aggregate.title,
      createdAt: aggregate.createdAt,
      updatedAt: aggregate.updatedAt,
    };
  }

  private toTurnDomain(record: TurnRow): ChatTranscriptTurnRecord {
    return {
      id: record.id,
      question: record.question,
      ...(record.images?.length ? { images: record.images } : {}),
      text: record.text,
      ...(record.preview ? { preview: record.preview } : {}),
      ...(record.settings ? { settings: record.settings } : {}),
      ...(record.recipes ? { recipes: record.recipes } : {}),
      ...(record.sources ? { sources: record.sources } : {}),
      ...(record.activity ? { activity: record.activity } : {}),
      ...(record.outcome ? { outcome: record.outcome } : {}),
      createdAt: record.createdAt,
    };
  }

  private toTurnRecord(
    aggregate: ChatConversationAggregate,
    turn: ChatTranscriptTurnRecord,
  ) {
    return {
      id: turn.id,
      conversationId: aggregate.id,
      seat: aggregate.seat,
      question: turn.question,
      images: turn.images ?? null,
      text: turn.text,
      preview: turn.preview ?? null,
      settings: turn.settings ?? null,
      recipes: turn.recipes ?? null,
      sources: turn.sources ?? null,
      activity: turn.activity ?? null,
      outcome: turn.outcome ?? null,
      createdAt: turn.createdAt,
    };
  }
}
