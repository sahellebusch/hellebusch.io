import { Module } from "@nestjs/common";
import { PreviewsModule } from "../previews/previews.module";
import { SettingsOrpcController } from "./application/controllers/settings.orpc.controller";
import { ApplySettingsPreviewCommandHandler } from "./application/cqrs/commands/apply-settings-preview.command";
import { StageSettingsPreviewCommandHandler } from "./application/cqrs/commands/stage-settings-preview.command";
import { StartCheckinSchedulerCommandHandler } from "./application/cqrs/commands/start-checkin-scheduler.command";
import { GetMemberSettingsQueryHandler } from "./application/cqrs/queries/get-member-settings.query";
import { CheckinSchedulerService } from "./application/services/checkin-scheduler.service";
import { MemberSettingsService } from "./application/services/member-settings.service";
import { PushCheckinService } from "./application/services/push-checkin.service";
import { CheckinSendRepositoryPort } from "./domain/ports/checkin-send-repository.port";
import { ClockPort } from "./domain/ports/clock.port";
import { MemberSettingsRepositoryPort } from "./domain/ports/member-settings-repository.port";
import { PushSenderPort } from "./domain/ports/push-sender.port";
import { PushSubscriptionRepositoryPort } from "./domain/ports/push-subscription-repository.port";
import { CheckinScheduleDomainService } from "./domain/services/checkin-schedule.service";
import { SettingsConfigurationDomainService } from "./domain/services/settings-configuration.service";
import { DrizzleCheckinSendAdapter } from "./infra/adapters/drizzle-checkin-send.adapter";
import { DrizzleMemberSettingsAdapter } from "./infra/adapters/drizzle-member-settings.adapter";
import { DrizzlePushSubscriptionAdapter } from "./infra/adapters/drizzle-push-subscription.adapter";
import { SystemClockAdapter } from "./infra/adapters/system-clock.adapter";
import { WebPushSenderAdapter } from "./infra/adapters/web-push-sender.adapter";

@Module({
  imports: [PreviewsModule],
  controllers: [SettingsOrpcController],
  providers: [
    SettingsConfigurationDomainService,
    CheckinScheduleDomainService,
    {
      provide: MemberSettingsRepositoryPort,
      useClass: DrizzleMemberSettingsAdapter,
    },
    {
      provide: PushSubscriptionRepositoryPort,
      useClass: DrizzlePushSubscriptionAdapter,
    },
    {
      provide: CheckinSendRepositoryPort,
      useClass: DrizzleCheckinSendAdapter,
    },
    {
      provide: PushSenderPort,
      useClass: WebPushSenderAdapter,
    },
    {
      provide: ClockPort,
      useClass: SystemClockAdapter,
    },
    MemberSettingsService,
    PushCheckinService,
    CheckinSchedulerService,
    GetMemberSettingsQueryHandler,
    StageSettingsPreviewCommandHandler,
    ApplySettingsPreviewCommandHandler,
    StartCheckinSchedulerCommandHandler,
  ],
  exports: [
    GetMemberSettingsQueryHandler,
    StageSettingsPreviewCommandHandler,
    ApplySettingsPreviewCommandHandler,
    StartCheckinSchedulerCommandHandler,
  ],
})
export class SettingsModule {}
