import { Inject, Injectable } from "@nestjs/common";
import type { Preview, RecipeCard } from "@house/contract";
import { createUlid } from "../../../../shared/ddd/ulid";
import { ExpiredOrMissingPreviewError } from "../../domain/errors/previews.error";
import {
  PendingPreviewPort,
  type PreviewDomain,
  type StagedPreviewRecord,
} from "../../domain/ports/pending-preview.port";

const PREVIEW_TTL_MS = 5 * 60_000;

export interface StagePreviewInput {
  readonly seat: number;
  readonly sessionKey: string;
  readonly domain: PreviewDomain;
  readonly action: string;
  readonly payload: unknown;
  readonly expectedRevision: number;
  readonly title: string;
  readonly changes: Preview["changes"];
  readonly recipe?: RecipeCard;
}

@Injectable()
export class PreviewVaultService {
  constructor(
    @Inject(PendingPreviewPort)
    private readonly previews: PendingPreviewPort,
  ) {}

  stage(input: StagePreviewInput): Preview {
    const id = createUlid();
    const now = Date.now();
    const preview: Preview = {
      id,
      title: input.title,
      changes: input.changes,
      ...(input.recipe ? { recipe: input.recipe } : {}),
    };
    this.previews.save(
      {
        id,
        sessionKey: input.sessionKey,
        seat: input.seat,
        domain: input.domain,
        action: input.action,
        payload: input.payload,
        expectedRevision: input.expectedRevision,
        preview,
        expiresAt: now + PREVIEW_TTL_MS,
      },
      now,
    );
    return preview;
  }

  promote(
    fromSessionKey: string,
    toSessionKey: string,
    previewId: string,
  ): boolean {
    const now = Date.now();
    const draft = this.previews.findOne(
      { where: { sessionKey: fromSessionKey } },
      now,
    );
    this.previews.delete({ where: { sessionKey: fromSessionKey } });
    if (!draft || draft.id !== previewId) {
      return false;
    }
    this.previews.save({ ...draft, sessionKey: toSessionKey }, now);
    return true;
  }

  discard(sessionKey: string): void {
    this.previews.delete({ where: { sessionKey } });
  }

  consume(seat: number, sessionKey: string, id: string): StagedPreviewRecord {
    const now = Date.now();
    const draft = this.previews.findOne({ where: { sessionKey } }, now);
    if (!draft || draft.id !== id || draft.seat !== seat) {
      throw new ExpiredOrMissingPreviewError();
    }
    this.previews.delete({ where: { sessionKey } });
    return draft;
  }
}
