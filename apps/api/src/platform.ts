import { Inject, Injectable } from "@nestjs/common";
import type { Session } from "./domains/identity/domain/entities/session.entity";
import { peptideStreak, RegimenService } from "./regimen";
import { household } from "./store";

@Injectable()
export class PlatformService {
  constructor(@Inject(RegimenService) private regimen: RegimenService) {}

  async listMyStreaks(session: Session) {
    const snapshot = await this.regimen.sync(session);
    const streak = peptideStreak(snapshot.data);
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
        const { data } = await this.regimen.syncSeat(seat);
        const streak = peptideStreak(data);
        return {
          displayName: data.preferences.displayName,
          current: streak.current,
          longest: streak.longest,
        };
      }),
    );
    return { items };
  }
}
