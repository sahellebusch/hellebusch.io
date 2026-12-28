import { Module } from "@nestjs/common";
import { ConsumePreviewCommandHandler } from "./application/cqrs/commands/consume-preview.command";
import { PromoteStagedPreviewCommandHandler } from "./application/cqrs/commands/promote-staged-preview.command";
import { StagePreviewCommandHandler } from "./application/cqrs/commands/stage-preview.command";
import { PreviewVaultService } from "./application/services/preview-vault.service";
import { PendingPreviewPort } from "./domain/ports/pending-preview.port";
import { InMemoryPendingPreviewAdapter } from "./infra/adapters/in-memory-pending-preview.adapter";

@Module({
  providers: [
    {
      provide: PendingPreviewPort,
      useClass: InMemoryPendingPreviewAdapter,
    },
    PreviewVaultService,
    StagePreviewCommandHandler,
    PromoteStagedPreviewCommandHandler,
    ConsumePreviewCommandHandler,
  ],
  exports: [
    StagePreviewCommandHandler,
    PromoteStagedPreviewCommandHandler,
    ConsumePreviewCommandHandler,
  ],
})
export class PreviewsModule {}
