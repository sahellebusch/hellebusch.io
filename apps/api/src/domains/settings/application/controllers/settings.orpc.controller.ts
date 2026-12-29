import { Controller, Inject } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { MemberSettingsService } from "../services/member-settings.service";
import { PushCheckinService } from "../services/push-checkin.service";

@Controller()
export class SettingsOrpcController {
  constructor(
    @Inject(MemberSettingsService)
    private readonly settings: MemberSettingsService,
    @Inject(PushCheckinService)
    private readonly checkins: PushCheckinService,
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

  @Implement(contract.getPushPublicKey)
  getPushPublicKey(@MemberSession() session: Session) {
    return implement(contract.getPushPublicKey).handler(({ input }) =>
      this.checkins.getPushPublicKey(session.seat, input.endpoint),
    );
  }

  @Implement(contract.savePushSubscription)
  savePushSubscription(@MemberSession() session: Session) {
    return implement(contract.savePushSubscription).handler(({ input }) =>
      this.checkins.savePushSubscription(session.seat, input),
    );
  }

  @Implement(contract.sendTestNotification)
  sendTestNotification(@MemberSession() session: Session) {
    return implement(contract.sendTestNotification).handler(({ input }) =>
      this.checkins.sendTestNotification(session.seat, input.endpoint),
    );
  }

  @Implement(contract.deletePushSubscription)
  deletePushSubscription(@MemberSession() session: Session) {
    return implement(contract.deletePushSubscription).handler(({ input }) =>
      this.checkins.deletePushSubscription(session.seat, input.endpoint),
    );
  }
}
