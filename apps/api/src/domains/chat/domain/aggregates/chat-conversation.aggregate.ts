import { z } from "zod";
import { createUlid } from "../../../../shared/ddd/ulid";
import { ChatRuleViolationError } from "../errors/chat.error";
import {
  chatTranscriptTurnSchema,
  domainEntityId,
  type ChatHistoryTurn,
  type ChatTranscriptTurnRecord,
  type ChatTurnActivityRecord,
  type ChatPreviewRecord,
  type ChatReplySourceRecord,
  type ChatSettingsRecord,
} from "../types/chat-transcript.types";

const conversationSchema = z.strictObject({
  id: domainEntityId,
  seat: z.number().int().min(1).max(2),
  title: z.string().trim().min(1).max(500),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  turns: z.array(chatTranscriptTurnSchema),
});

export type ChatConversationProps = z.infer<typeof conversationSchema>;

function conversationTitle(value: string): string {
  return value.trim().slice(0, 500).trim();
}

export type ChatTurnDraft = {
  readonly question: string;
  readonly text: string;
  readonly preview?: ChatPreviewRecord;
  readonly settings?: ChatSettingsRecord;
  readonly sources?: readonly ChatReplySourceRecord[];
  readonly activity?: ChatTurnActivityRecord;
};

export class ChatConversationAggregate {
  readonly id: string;
  readonly seat: number;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  private readonly snapshot: ChatTranscriptTurnRecord[];

  private constructor(props: ChatConversationProps) {
    this.id = props.id;
    this.seat = props.seat;
    this.title = props.title;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
    this.snapshot = structuredClone(props.turns);
  }

  static create(props: ChatConversationProps): ChatConversationAggregate {
    const parsed = conversationSchema.safeParse(props);
    if (!parsed.success) {
      throw new ChatRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid chat conversation.",
      );
    }
    return new ChatConversationAggregate(parsed.data);
  }

  static start(props: {
    seat: number;
    title: string;
    now: string;
  }): ChatConversationAggregate {
    return ChatConversationAggregate.create({
      id: createUlid(),
      seat: props.seat,
      title: conversationTitle(props.title),
      createdAt: props.now,
      updatedAt: props.now,
      turns: [],
    });
  }

  get turns(): ChatTranscriptTurnRecord[] {
    return structuredClone(this.snapshot);
  }

  appendTurn(draft: ChatTurnDraft, now: string): ChatConversationAggregate {
    const parsedTurn = chatTranscriptTurnSchema.safeParse({
      id: createUlid(),
      question: draft.question,
      text: draft.text,
      ...(draft.preview ? { preview: draft.preview } : {}),
      ...(draft.settings ? { settings: draft.settings } : {}),
      ...(draft.sources?.length ? { sources: [...draft.sources] } : {}),
      ...(draft.activity &&
      (draft.activity.thinking || draft.activity.tools.length)
        ? { activity: draft.activity }
        : {}),
      createdAt: now,
    });
    if (!parsedTurn.success) {
      throw new ChatRuleViolationError(
        parsedTurn.error.issues[0]?.message ?? "Invalid chat turn.",
      );
    }
    const turn = parsedTurn.data;
    return ChatConversationAggregate.create({
      id: this.id,
      seat: this.seat,
      title:
        this.snapshot.length === 0
          ? conversationTitle(draft.question)
          : this.title,
      createdAt: this.createdAt,
      updatedAt: now,
      turns: [...this.snapshot, turn],
    });
  }

  rename(title: string): ChatConversationAggregate {
    return ChatConversationAggregate.create({
      id: this.id,
      seat: this.seat,
      title,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      turns: this.snapshot,
    });
  }

  recordOutcome(
    previewId: string,
    outcome: string,
    now: string,
  ): ChatConversationAggregate {
    let found = false;
    const turns = this.snapshot.map((turn) => {
      if (turn.preview?.id !== previewId) return turn;
      found = true;
      return { ...turn, outcome };
    });
    if (!found) return this;
    return ChatConversationAggregate.create({
      id: this.id,
      seat: this.seat,
      title: this.title,
      createdAt: this.createdAt,
      updatedAt: now,
      turns,
    });
  }

  modelHistory(limit = 20): ChatHistoryTurn[] {
    return this.snapshot
      .flatMap((turn) => [
        { role: "user" as const, text: turn.question },
        { role: "assistant" as const, text: turn.outcome ?? turn.text },
      ])
      .slice(-limit);
  }
}
