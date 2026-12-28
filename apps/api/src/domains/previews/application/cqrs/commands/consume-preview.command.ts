import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import type { StagedPreviewRecord } from "../../../domain/ports/pending-preview.port";
import { PreviewVaultService } from "../../services/preview-vault.service";

export class ConsumePreviewCommand extends Command<StagedPreviewRecord> {
  readonly seat: number;
  readonly sessionKey: string;
  readonly previewId: string;

  constructor(props: { seat: number; sessionKey: string; previewId: string }) {
    super();
    this.seat = props.seat;
    this.sessionKey = props.sessionKey;
    this.previewId = props.previewId;
  }
}

@Injectable()
export class ConsumePreviewCommandHandler {
  constructor(
    @Inject(PreviewVaultService)
    private readonly vault: PreviewVaultService,
  ) {}

  execute(command: ConsumePreviewCommand): StagedPreviewRecord {
    return this.vault.consume(
      command.seat,
      command.sessionKey,
      command.previewId,
    );
  }
}
