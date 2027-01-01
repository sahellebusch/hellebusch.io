import { z } from "zod";

export const domainEntityId = z.ulid();

const domainName = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\d][\p{L}\d .'-]*$/u);

export const chatImageSchema = z.strictObject({
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().min(1).max(2_000_000),
});
export type ChatImageRecord = z.infer<typeof chatImageSchema>;

export const chatRecipeIngredientSchema = z.strictObject({
  quantity: z.string().trim().max(40).optional(),
  unit: z.string().trim().max(24).optional(),
  item: z.string().trim().min(1).max(80),
  note: z.string().trim().max(80).optional(),
});

export const chatRecipeCardSchema = z.strictObject({
  id: domainEntityId.optional(),
  title: z.string().trim().min(1).max(80),
  summary: z.string().trim().max(400).optional(),
  servings: z.number().int().min(1).max(48).optional(),
  prepMinutes: z.number().int().min(0).max(1440).optional(),
  cookMinutes: z.number().int().min(0).max(1440).optional(),
  ingredients: z.array(chatRecipeIngredientSchema).min(1).max(40),
  steps: z.array(z.string().trim().min(1).max(500)).min(1).max(40),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
  sourceUrl: z.url().max(2048).optional(),
  sourceTitle: z.string().trim().min(1).max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
  revision: z.number().int().min(0).optional(),
  hasPhoto: z.boolean().optional(),
  photo: chatImageSchema.optional(),
});
export type ChatRecipeCardRecord = z.infer<typeof chatRecipeCardSchema>;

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
  recipe: chatRecipeCardSchema.optional(),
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

export const chatTranscriptTurnSchema = z
  .strictObject({
    id: domainEntityId,
    question: z.string().trim().max(10_000),
    images: z.array(chatImageSchema).max(4).optional(),
    text: z.string().min(1).max(4000),
    preview: chatPreviewSchema.optional(),
    settings: chatSettingsSchema.optional(),
    recipes: z.array(chatRecipeCardSchema).max(8).optional(),
    sources: z.array(chatReplySourceSchema).max(12).optional(),
    activity: chatTurnActivitySchema.optional(),
    outcome: z.string().trim().min(1).max(240).optional(),
    createdAt: z.string().min(1),
  })
  .refine((turn) => Boolean(turn.question || turn.images?.length), {
    message: "A chat turn needs a message or a photo.",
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
  readonly images?: readonly ChatImageRecord[];
};
