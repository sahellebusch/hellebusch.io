import type {
  DeleteOptions,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";

export type PreviewDomain =
  "settings" | "health" | "workout" | "kitchen" | "chores";

export interface PreviewChangeItem {
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

export interface StagedPreviewView {
  readonly id: string;
  readonly title: string;
  readonly changes: readonly PreviewChangeItem[];
}

export interface StagedPreviewRecord {
  readonly id: string;
  readonly sessionKey: string;
  readonly seat: number;
  readonly domain: PreviewDomain;
  readonly action: string;
  readonly payload: unknown;
  readonly expectedRevision: number;
  readonly preview: StagedPreviewView;
  readonly expiresAt: number;
}

export type PendingPreviewWhereUnique = WhereUnique<{
  sessionKey: string;
}>;

export type FindOnePendingPreviewOptions = {
  where: PendingPreviewWhereUnique;
};

export type DeletePendingPreviewOptions =
  DeleteOptions<PendingPreviewWhereUnique>;

export abstract class PendingPreviewPort {
  abstract findOne(
    options: FindOnePendingPreviewOptions,
    now?: number,
  ): StagedPreviewRecord | null;
  abstract save(record: StagedPreviewRecord, now?: number): void;
  abstract delete(options: DeletePendingPreviewOptions): void;
}
