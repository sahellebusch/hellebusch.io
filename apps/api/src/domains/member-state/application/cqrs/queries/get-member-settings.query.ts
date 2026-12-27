import { Inject, Injectable } from "@nestjs/common";
import type { Settings } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { MemberSettingsService } from "../../services/member-settings.service";

export class GetMemberSettingsQuery extends Query<Settings> {
  readonly seat: number;

  constructor({ seat }: { seat: number }) {
    super();
    this.seat = seat;
  }
}

@Injectable()
export class GetMemberSettingsQueryHandler {
  constructor(
    @Inject(MemberSettingsService)
    private readonly settings: MemberSettingsService,
  ) {}

  execute(query: GetMemberSettingsQuery): Promise<Settings> {
    return this.settings.getSettings({ seat: query.seat });
  }
}
