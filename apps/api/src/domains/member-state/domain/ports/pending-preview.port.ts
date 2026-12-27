import type { Settings } from "@house/contract";
import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";

export interface PendingPreview {
  readonly id: string;
  readonly sessionKey: string;
  readonly seat: number;
  readonly revision: number;
  readonly data: Settings;
  readonly expiresAt: number;
}

export type PendingPreviewWhereUnique = WhereUnique<{ sessionKey: string }>;
export type FindOnePendingPreviewOptions = { where: PendingPreviewWhereUnique };

export abstract class PendingPreviewPort {
  abstract findOne(
    options: FindOnePendingPreviewOptions,
    now?: number,
  ): PendingPreview | null;

  abstract save(preview: PendingPreview, now?: number): void;

  abstract delete(options: FindOnePendingPreviewOptions): void;
}
