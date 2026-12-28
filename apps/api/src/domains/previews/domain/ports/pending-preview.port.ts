import type { Preview } from "@house/contract";
import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";

export type PreviewDomain = "settings" | "health";

export interface StagedPreviewRecord {
  readonly id: string;
  readonly sessionKey: string;
  readonly seat: number;
  readonly domain: PreviewDomain;
  readonly action: string;
  readonly payload: unknown;
  readonly expectedRevision: number;
  readonly preview: Preview;
  readonly expiresAt: number;
}

export type PendingPreviewWhereUnique = WhereUnique<{
  sessionKey: string;
}>;

export type FindOnePendingPreviewOptions = {
  where: PendingPreviewWhereUnique;
};

export type DeletePendingPreviewOptions = {
  where: PendingPreviewWhereUnique;
};

export abstract class PendingPreviewPort {
  abstract findOne(
    options: FindOnePendingPreviewOptions,
    now?: number,
  ): StagedPreviewRecord | null;
  abstract save(record: StagedPreviewRecord, now?: number): void;
  abstract delete(options: DeletePendingPreviewOptions): void;
}
