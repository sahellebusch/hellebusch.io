import { Module } from "@nestjs/common";
import { MemberStateOrpcController } from "./application/controllers/member-state.orpc.controller";
import { PromoteStagedPreviewCommandHandler } from "./application/cqrs/commands/promote-staged-preview.command";
import { StageMemberPreviewCommandHandler } from "./application/cqrs/commands/stage-member-preview.command";
import { GetMemberSettingsQueryHandler } from "./application/cqrs/queries/get-member-settings.query";
import { GetPeptideStreakQueryHandler } from "./application/cqrs/queries/get-peptide-streak.query";
import { MemberOccurrenceSyncService } from "./application/services/member-occurrence-sync.service";
import { MemberPreviewService } from "./application/services/member-preview.service";
import { MemberRegimenService } from "./application/services/member-regimen.service";
import { MemberSettingsService } from "./application/services/member-settings.service";
import { MemberStateRepositoryPort } from "./domain/ports/member-state-repository.port";
import { PendingPreviewPort } from "./domain/ports/pending-preview.port";
import { CalendarDomainService } from "./domain/services/calendar.service";
import { MemberConfigurationDomainService } from "./domain/services/configuration.service";
import { HistoryDomainService } from "./domain/services/history.service";
import { RegimenDomainService } from "./domain/services/regimen.service";
import { StreakDomainService } from "./domain/services/streak.service";
import { DrizzleMemberStateAdapter } from "./infra/adapters/drizzle-member-state.adapter";
import { InMemoryPendingPreviewAdapter } from "./infra/adapters/in-memory-pending-preview.adapter";

@Module({
  controllers: [MemberStateOrpcController],
  providers: [
    CalendarDomainService,
    HistoryDomainService,
    StreakDomainService,
    MemberConfigurationDomainService,
    RegimenDomainService,
    {
      provide: MemberStateRepositoryPort,
      useClass: DrizzleMemberStateAdapter,
    },
    {
      provide: PendingPreviewPort,
      useClass: InMemoryPendingPreviewAdapter,
    },
    MemberOccurrenceSyncService,
    MemberPreviewService,
    MemberSettingsService,
    MemberRegimenService,
    GetMemberSettingsQueryHandler,
    GetPeptideStreakQueryHandler,
    StageMemberPreviewCommandHandler,
    PromoteStagedPreviewCommandHandler,
  ],
  exports: [
    GetMemberSettingsQueryHandler,
    GetPeptideStreakQueryHandler,
    StageMemberPreviewCommandHandler,
    PromoteStagedPreviewCommandHandler,
  ],
})
export class MemberStateModule {}
