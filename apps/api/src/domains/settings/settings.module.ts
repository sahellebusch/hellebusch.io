import { Module } from "@nestjs/common";
import { PreviewsModule } from "../previews/previews.module";
import { SettingsOrpcController } from "./application/controllers/settings.orpc.controller";
import { ApplySettingsPreviewCommandHandler } from "./application/cqrs/commands/apply-settings-preview.command";
import { StageSettingsPreviewCommandHandler } from "./application/cqrs/commands/stage-settings-preview.command";
import { GetMemberSettingsQueryHandler } from "./application/cqrs/queries/get-member-settings.query";
import { MemberSettingsService } from "./application/services/member-settings.service";
import { MemberSettingsRepositoryPort } from "./domain/ports/member-settings-repository.port";
import { SettingsConfigurationDomainService } from "./domain/services/settings-configuration.service";
import { DrizzleMemberSettingsAdapter } from "./infra/adapters/drizzle-member-settings.adapter";

@Module({
  imports: [PreviewsModule],
  controllers: [SettingsOrpcController],
  providers: [
    SettingsConfigurationDomainService,
    {
      provide: MemberSettingsRepositoryPort,
      useClass: DrizzleMemberSettingsAdapter,
    },
    MemberSettingsService,
    GetMemberSettingsQueryHandler,
    StageSettingsPreviewCommandHandler,
    ApplySettingsPreviewCommandHandler,
  ],
  exports: [
    GetMemberSettingsQueryHandler,
    StageSettingsPreviewCommandHandler,
    ApplySettingsPreviewCommandHandler,
  ],
})
export class SettingsModule {}
