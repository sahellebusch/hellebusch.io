import { z } from "zod";

export const domainEntityId = z.ulid();

const domainName = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\d][\p{L}\d .'-]*$/u);

export const chatPreviewSchema = z.strictObject({
  id: domainEntityId,
  title: z.string(),
  changes: z
    .array(
      z.strictObject({
        label: z.string(),
        before: z.string(),
        after: z.string(),
      }),
    )
    .min(1),
});
export type ChatPreviewRecord = z.infer<typeof chatPreviewSchema>;

export const chatSettingsSchema = z.strictObject({
  preferences: z.strictObject({
    displayName: domainName,
    timeZone: z.string().max(64),
    clock: z.enum(["12h", "24h"]),
  }),
});
export type ChatSettingsRecord = z.infer<typeof chatSettingsSchema>;

export const chatReplySourceSchema = z.strictObject({
  url: z.url().max(2048),
  title: z.string().trim().min(1).max(200).optional(),
});
export type ChatReplySourceRecord = z.infer<typeof chatReplySourceSchema>;

export const chatTurnActivitySchema = z.strictObject({
  thinking: z.string().max(32_000),
  tools: z
    .array(
      z.strictObject({
        type: z.literal("tool"),
        id: z.string().min(1).max(128),
        name: z.string().min(1).max(64),
        title: z.string().min(1).max(120),
        status: z.enum(["running", "done", "error"]),
        detail: z.string().max(240).optional(),
      }),
    )
    .max(24),
});
export type ChatTurnActivityRecord = z.infer<typeof chatTurnActivitySchema>;

export const chatTranscriptTurnSchema = z.strictObject({
  id: domainEntityId,
  question: z.string().trim().min(1).max(10_000),
  text: z.string().min(1).max(4000),
  preview: chatPreviewSchema.optional(),
  settings: chatSettingsSchema.optional(),
  sources: z.array(chatReplySourceSchema).max(12).optional(),
  activity: chatTurnActivitySchema.optional(),
  outcome: z.string().trim().min(1).max(240).optional(),
  createdAt: z.string().min(1),
});
export type ChatTranscriptTurnRecord = z.infer<typeof chatTranscriptTurnSchema>;

export type ChatConversationSummaryRecord = {
  readonly id: string;
  readonly seat: number;
  readonly title: string;
  readonly updatedAt: string;
  readonly seq: number;
};

export type ChatConversationPageRecord = {
  readonly items: ChatConversationSummaryRecord[];
  readonly nextCursor?: string;
};

export type ChatHistoryTurn = {
  readonly role: "user" | "assistant";
  readonly text: string;
};
