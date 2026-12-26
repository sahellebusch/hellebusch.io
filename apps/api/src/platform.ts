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

  listMyStreaks(session: Session) {
    this.regimen.sync(session);
    const streak = peptideStreak(this.store.read(session.seat).data);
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

  listHouseholdStreaks(session: Session) {
    this.regimen.sync(session);
    return {
      items: household.map(({ seat }) => {
        const data = this.store.read(seat).data;
        const streak = peptideStreak(data);
        return {
          displayName: data.preferences.displayName,
          current: streak.current,
          longest: streak.longest,
        };
      }),
    };
  }
}
