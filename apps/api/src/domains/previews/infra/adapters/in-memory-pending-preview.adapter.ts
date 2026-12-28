import { Injectable } from "@nestjs/common";
import {
  type DeletePendingPreviewOptions,
  type FindOnePendingPreviewOptions,
  PendingPreviewPort,
  type StagedPreviewRecord,
} from "../../domain/ports/pending-preview.port";

const MAX_PENDING_PREVIEWS = 256;

@Injectable()
export class InMemoryPendingPreviewAdapter extends PendingPreviewPort {
  private readonly store = new Map<string, StagedPreviewRecord>();

  findOne(
    { where }: FindOnePendingPreviewOptions,
    now = Date.now(),
  ): StagedPreviewRecord | null {
    this.sweep(now);
    const record = this.store.get(where.sessionKey);
    if (!record || record.expiresAt <= now) {
      this.store.delete(where.sessionKey);
      return null;
    }
    return structuredClone(record);
  }

  save(record: StagedPreviewRecord, now = Date.now()): void {
    this.sweep(now);
    this.store.delete(record.sessionKey);
    while (this.store.size >= MAX_PENDING_PREVIEWS) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
    this.store.set(record.sessionKey, structuredClone(record));
  }

  delete({ where }: DeletePendingPreviewOptions): void {
    this.store.delete(where.sessionKey);
  }

  private sweep(now: number): void {
    for (const [key, entry] of this.store) {
      if (entry.expiresAt <= now) {
        this.store.delete(key);
      }
    }
  }
}
