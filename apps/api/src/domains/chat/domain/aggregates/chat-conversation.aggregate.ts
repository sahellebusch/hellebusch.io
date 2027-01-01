import { z } from "zod";
import { createUlid } from "../../../../shared/ddd/ulid";
import { ChatRuleViolationError } from "../errors/chat.error";
import {
  chatTranscriptTurnSchema,
  domainEntityId,
  type ChatHistoryTurn,
  type ChatImageRecord,
  type ChatTranscriptTurnRecord,
  type ChatTurnActivityRecord,
  type ChatPreviewRecord,
  type ChatRecipeCardRecord,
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

function capHistoryImages(history: ChatHistoryTurn[]): ChatHistoryTurn[] {
  let remainingTurns = 2;
  let remainingImages = 4;
  return history
    .map((turn, index) => ({ turn, index }))
    .reverse()
    .map(({ turn }) => {
      if (turn.role !== "user" || !turn.images?.length) return turn;
      if (remainingTurns <= 0 || remainingImages <= 0) {
        return { role: turn.role, text: turn.text };
      }
      const images = turn.images.slice(0, remainingImages);
      remainingTurns -= 1;
      remainingImages -= images.length;
      return { ...turn, images };
    })
    .reverse();
}

export type ChatTurnDraft = {
  readonly question: string;
  readonly images?: readonly ChatImageRecord[];
  readonly text: string;
  readonly preview?: ChatPreviewRecord;
  readonly settings?: ChatSettingsRecord;
  readonly recipes?: readonly ChatRecipeCardRecord[];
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
      title: conversationTitle(props.title) || "Photo",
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
      ...(draft.images?.length ? { images: [...draft.images] } : {}),
      text: draft.text,
      ...(draft.preview ? { preview: draft.preview } : {}),
      ...(draft.settings ? { settings: draft.settings } : {}),
      ...(draft.recipes?.length ? { recipes: [...draft.recipes] } : {}),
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
          ? conversationTitle(draft.question) ||
            (draft.images?.length ? "Photo" : "")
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
    const history = this.snapshot.flatMap((turn) => [
      {
        role: "user" as const,
        text: turn.question,
        ...(turn.images?.length ? { images: turn.images } : {}),
      },
      { role: "assistant" as const, text: turn.outcome ?? turn.text },
    ]);
    return capHistoryImages(history.slice(-limit));
  }

  recentImages(): ChatImageRecord[] {
    for (let index = this.snapshot.length - 1; index >= 0; index -= 1) {
      const images = this.snapshot[index]?.images;
      if (images?.length) return [...images];
    }
    return [];
  }
}
