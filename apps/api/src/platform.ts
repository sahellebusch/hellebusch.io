import { Inject, Injectable } from "@nestjs/common";
import type { Session } from "./access";
import { peptideStreak, RegimenService } from "./regimen";
import { household, Store } from "./store";

@Injectable()
export class PlatformService {
  constructor(
    @Inject(Store) private store: Store,
    @Inject(RegimenService) private regimen: RegimenService,
  ) {}

  async listMyStreaks(session: Session) {
    await this.regimen.sync(session);
    const streak = peptideStreak((await this.store.read(session.seat)).data);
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

  async listHouseholdStreaks(session: Session) {
    await this.regimen.sync(session);
    return {
      items: await Promise.all(
        household.map(async ({ seat }) => {
          const data = (await this.store.read(seat)).data;
          const streak = peptideStreak(data);
          return {
            displayName: data.preferences.displayName,
            current: streak.current,
            longest: streak.longest,
          };
        }),
      ),
    };
  }
}
