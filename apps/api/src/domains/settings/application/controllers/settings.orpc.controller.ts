import { Controller, Inject } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { MemberSettingsService } from "../services/member-settings.service";

@Controller()
export class SettingsOrpcController {
  constructor(
    @Inject(MemberSettingsService)
    private readonly settings: MemberSettingsService,
  ) {}

  @Implement(contract.getSettings)
  getSettings(@MemberSession() session: Session) {
    return implement(contract.getSettings).handler(() =>
      this.settings.getSettings(session.seat),
    );
  }

  @Implement(contract.updatePreferences)
  updatePreferences(@MemberSession() session: Session) {
    return implement(contract.updatePreferences).handler(({ input }) =>
      this.settings.updatePreferences(session, input),
    );
  }

  @Implement(contract.updateReminders)
  updateReminders(@MemberSession() session: Session) {
    return implement(contract.updateReminders).handler(({ input }) =>
      this.settings.updateReminders(session, input),
    );
  }
}
