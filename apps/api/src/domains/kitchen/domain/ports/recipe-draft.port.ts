import type { RecipeDraftRecord } from "../types/kitchen.types";

export type RecipeDraftImage = {
  readonly mediaType: "image/jpeg" | "image/png" | "image/webp";
  readonly data: Uint8Array;
};

export abstract class RecipeDraftPort {
  abstract structure(input: {
    text?: string;
    image?: RecipeDraftImage;
    sourceUrl?: string;
    sourceTitle?: string;
  }): Promise<RecipeDraftRecord>;
}
