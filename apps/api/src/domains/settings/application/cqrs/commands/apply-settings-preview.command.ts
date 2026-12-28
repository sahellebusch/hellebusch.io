import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { MemberSettingsService } from "../../services/member-settings.service";

export class ApplySettingsPreviewCommand extends Command<void> {
  readonly seat: number;
  readonly expectedRevision: number;
  readonly payload: unknown;

  constructor(props: {
    seat: number;
    expectedRevision: number;
    payload: unknown;
  }) {
    super();
    this.seat = props.seat;
    this.expectedRevision = props.expectedRevision;
    this.payload = props.payload;
  }
}

@Injectable()
export class ApplySettingsPreviewCommandHandler {
  constructor(
    @Inject(MemberSettingsService)
    private readonly settings: MemberSettingsService,
  ) {}

  execute(command: ApplySettingsPreviewCommand): Promise<void> {
    return this.settings.applyStagedPreview(
      command.seat,
      command.expectedRevision,
      command.payload,
    );
  }
}
