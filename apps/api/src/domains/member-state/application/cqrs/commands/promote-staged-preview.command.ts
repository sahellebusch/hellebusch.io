import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { MemberPreviewService } from "../../services/member-preview.service";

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
    @Inject(MemberPreviewService)
    private readonly previews: MemberPreviewService,
  ) {}

  execute(command: PromoteStagedPreviewCommand): boolean {
    return this.previews.promoteStagedPreview(
      command.fromSessionKey,
      command.toSessionKey,
      command.previewId,
    );
  }

  discard(sessionKey: string): void {
    this.previews.discardSessionPreview(sessionKey);
  }
}
