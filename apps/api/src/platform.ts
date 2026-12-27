import { Inject, Injectable } from "@nestjs/common";
import { household } from "./domains/identity/domain/contracts/household-roster";
import type { Session } from "./domains/identity/domain/entities/session.entity";
import {
  GetPeptideStreakQuery,
  GetPeptideStreakQueryHandler,
} from "./domains/member-state/application/cqrs/queries/get-peptide-streak.query";

@Injectable()
export class PlatformService {
  constructor(
    @Inject(GetPeptideStreakQueryHandler)
    private readonly getPeptideStreak: GetPeptideStreakQueryHandler,
  ) {}

  async listMyStreaks(session: Session) {
    const streak = await this.getPeptideStreak.execute(
      new GetPeptideStreakQuery({ seat: session.seat }),
    );
    return {
      items: [
        {
          track: "regimen.peptide" as const,
          current: streak.current,
          longest: streak.longest,
        },
      ],
    };
  }

  async listHouseholdStreaks(_session: Session) {
    const items = await Promise.all(
      household.map(async ({ seat }) => {
        const streak = await this.getPeptideStreak.execute(
          new GetPeptideStreakQuery({ seat }),
        );
        return {
          displayName: streak.displayName,
          current: streak.current,
          longest: streak.longest,
        };
      }),
    );
    return { items };
  }
}
