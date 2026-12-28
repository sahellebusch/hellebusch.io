import { Module } from "@nestjs/common";
import { PreviewsModule } from "../previews/previews.module";
import { SettingsModule } from "../settings/settings.module";
import { HealthOrpcController } from "./application/controllers/health.orpc.controller";
import { ApplyHealthPreviewCommandHandler } from "./application/cqrs/commands/apply-health-preview.command";
import { GetRegimenFactsQueryHandler } from "./application/cqrs/queries/get-regimen-facts.query";
import { StageHealthPreviewCommandHandler } from "./application/cqrs/commands/stage-health-preview.command";
import { HealthService } from "./application/services/health.service";
import { HealthRepositoryPort } from "./domain/ports/health-repository.port";
import { CalendarDomainService } from "./domain/services/calendar.service";
import { DilutionConversionDomainService } from "./domain/services/dilution-conversion.service";
import { HealthConfigurationDomainService } from "./domain/services/health-configuration.service";
import { RegimenDomainService } from "./domain/services/regimen.service";
import { StreakDomainService } from "./domain/services/streak.service";
import { DrizzleHealthAdapter } from "./infra/adapters/drizzle-health.adapter";

@Module({
  imports: [SettingsModule, PreviewsModule],
  controllers: [HealthOrpcController],
  providers: [
    CalendarDomainService,
    DilutionConversionDomainService,
    StreakDomainService,
    HealthConfigurationDomainService,
    RegimenDomainService,
    {
      provide: HealthRepositoryPort,
      useClass: DrizzleHealthAdapter,
    },
    HealthService,
    StageHealthPreviewCommandHandler,
    ApplyHealthPreviewCommandHandler,
    GetRegimenFactsQueryHandler,
  ],
  exports: [
    StageHealthPreviewCommandHandler,
    ApplyHealthPreviewCommandHandler,
    GetRegimenFactsQueryHandler,
  ],
})
export class HealthModule {}
