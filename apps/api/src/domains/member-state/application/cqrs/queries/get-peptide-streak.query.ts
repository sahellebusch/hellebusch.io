import { Inject, Injectable } from "@nestjs/common";
import { Query } from "../../../../../shared/ddd/cqrs";
import { StreakDomainService } from "../../../domain/services/streak.service";
import { MemberOccurrenceSyncService } from "../../services/member-occurrence-sync.service";

export interface PeptideStreakSummary {
  readonly displayName: string;
  readonly current: number;
  readonly longest: number;
}

export class GetPeptideStreakQuery extends Query<PeptideStreakSummary> {
  readonly seat: number;

  constructor({ seat }: { seat: number }) {
    super();
    this.seat = seat;
  }
}

@Injectable()
export class GetPeptideStreakQueryHandler {
  constructor(
    @Inject(MemberOccurrenceSyncService)
    private readonly occurrenceSync: MemberOccurrenceSyncService,
    @Inject(StreakDomainService)
    private readonly streaks: StreakDomainService,
  ) {}

  async execute(query: GetPeptideStreakQuery): Promise<PeptideStreakSummary> {
    const aggregate = await this.occurrenceSync.syncSeat(query.seat);
    const data = aggregate.data;
    const streak = this.streaks.calculatePeptideStreak(data);
    return {
      displayName: data.preferences.displayName,
      current: streak.current,
      longest: streak.longest,
    };
  }
}
