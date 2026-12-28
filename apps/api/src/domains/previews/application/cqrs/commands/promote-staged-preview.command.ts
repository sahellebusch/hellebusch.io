import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { PreviewVaultService } from "../../services/preview-vault.service";

export class PromoteStagedPreviewCommand extends Command<boolean> {
  readonly fromSessionKey: string;
  readonly toSessionKey: string;
  readonly previewId: string;

  constructor(props: {
    fromSessionKey: string;
    toSessionKey: string;
    previewId: string;
  }) {
    super();
    this.fromSessionKey = props.fromSessionKey;
    this.toSessionKey = props.toSessionKey;
    this.previewId = props.previewId;
  }
}

@Injectable()
export class PromoteStagedPreviewCommandHandler {
  constructor(
    @Inject(PreviewVaultService)
    private readonly vault: PreviewVaultService,
  ) {}

  execute(command: PromoteStagedPreviewCommand): boolean {
    return this.vault.promote(
      command.fromSessionKey,
      command.toSessionKey,
      command.previewId,
    );
  }

  discard(sessionKey: string): void {
    this.vault.discard(sessionKey);
  }
}
