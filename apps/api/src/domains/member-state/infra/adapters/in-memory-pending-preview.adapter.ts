import { Injectable } from "@nestjs/common";
import {
  type FindOnePendingPreviewOptions,
  type PendingPreview,
  PendingPreviewPort,
} from "../../domain/ports/pending-preview.port";

@Injectable()
export class InMemoryPendingPreviewAdapter extends PendingPreviewPort {
  private readonly previews = new Map<string, PendingPreview>();

  findOne(
    { where }: FindOnePendingPreviewOptions,
    now = Date.now(),
  ): PendingPreview | null {
    this.pruneExpired(now);
    return this.previews.get(where.sessionKey) ?? null;
  }

  save(preview: PendingPreview, now = Date.now()): void {
    this.pruneExpired(now);
    this.previews.set(preview.sessionKey, preview);
  }

  delete({ where }: FindOnePendingPreviewOptions): void {
    this.previews.delete(where.sessionKey);
  }

  private pruneExpired(now: number): void {
    for (const [sessionKey, preview] of this.previews) {
      if (preview.expiresAt <= now) {
        this.previews.delete(sessionKey);
      }
    }
  }
}
