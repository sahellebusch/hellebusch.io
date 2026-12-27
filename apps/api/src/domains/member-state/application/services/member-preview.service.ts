import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { Preview, Settings } from "@house/contract";
import { MemberStateAggregate } from "../../domain/aggregates/member-state.aggregate";
import {
  ExpiredOrMissingPreviewError,
  MemberSeatNotFoundError,
} from "../../domain/errors/member-state.error";
import { MemberStateRepositoryPort } from "../../domain/ports/member-state-repository.port";
import { PendingPreviewPort } from "../../domain/ports/pending-preview.port";
import { CalendarDomainService } from "../../domain/services/calendar.service";
import type { StagedConfigurationChange } from "../../domain/services/configuration.service";
import { HistoryDomainService } from "../../domain/services/history.service";

const PREVIEW_TTL_MS = 5 * 60_000;

export interface SessionScope {
  readonly seat: number;
  readonly key: string;
}

@Injectable()
export class MemberPreviewService {
  constructor(
    @Inject(MemberStateRepositoryPort)
    private readonly repository: MemberStateRepositoryPort,
    @Inject(PendingPreviewPort)
    private readonly previews: PendingPreviewPort,
    @Inject(HistoryDomainService)
    private readonly history: HistoryDomainService,
    @Inject(CalendarDomainService)
    private readonly calendar: CalendarDomainService,
  ) {}

  stage(scope: SessionScope, change: StagedConfigurationChange): Preview {
    const id = randomUUID();
    const now = Date.now();
    this.previews.save(
      {
        id,
        sessionKey: scope.key,
        seat: scope.seat,
        revision: change.nextAggregate.revision,
        data: change.nextAggregate.data,
        expiresAt: now + PREVIEW_TTL_MS,
      },
      now,
    );
    return {
      id,
      title: change.title,
      changes: change.changes,
    };
  }

  promoteStagedPreview(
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

  discardSessionPreview(sessionKey: string): void {
    this.previews.delete({ where: { sessionKey } });
  }

  // Deliberately not exposed as a chat tool. Only user-triggered confirmation calls this.
  async decide(
    scope: SessionScope,
    id: string,
    confirm: boolean,
  ): Promise<Settings> {
    const now = Date.now();
    const draft = this.previews.findOne(
      { where: { sessionKey: scope.key } },
      now,
    );
    if (!draft || draft.id !== id || draft.seat !== scope.seat) {
      throw new ExpiredOrMissingPreviewError();
    }
    this.previews.delete({ where: { sessionKey: scope.key } });

    if (confirm) {
      const current = await this.loadSeat(scope.seat);
      const stamped = this.history.recordConfigurationChanges(
        current.data,
        draft.data,
        this.calendar.localStamp(draft.data.preferences.timeZone),
      );
      const nextAggregate = MemberStateAggregate.create({
        seat: scope.seat,
        revision: draft.revision,
        data: stamped,
      });
      await this.repository.save(nextAggregate, draft.revision);
    }

    return (await this.loadSeat(scope.seat)).data;
  }

  private async loadSeat(seat: number): Promise<MemberStateAggregate> {
    const aggregate = await this.repository.findOne({ where: { seat } });
    if (!aggregate) throw new MemberSeatNotFoundError(seat);
    return aggregate;
  }
}
