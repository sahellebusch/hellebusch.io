import { Inject, Injectable } from "@nestjs/common";
import type { Input, Preview } from "@house/contract";
import { Command } from "../../../../../shared/ddd/cqrs";
import {
  MemberSettingsService,
  type PreviewableOperation,
} from "../../services/member-settings.service";

export class StageMemberPreviewCommand<
  K extends PreviewableOperation = PreviewableOperation,
> extends Command<Preview> {
  readonly seat: number;
  readonly sessionKey: string;
  readonly operation: K;
  readonly input: Input<K>;

  constructor(props: {
    seat: number;
    sessionKey: string;
    operation: K;
    input: Input<K>;
  }) {
    super();
    this.seat = props.seat;
    this.sessionKey = props.sessionKey;
    this.operation = props.operation;
    this.input = props.input;
  }
}

@Injectable()
export class StageMemberPreviewCommandHandler {
  constructor(
    @Inject(MemberSettingsService)
    private readonly settings: MemberSettingsService,
  ) {}

  execute<K extends PreviewableOperation>(
    command: StageMemberPreviewCommand<K>,
  ): Promise<Preview> {
    return this.settings.stageOperation(
      { seat: command.seat, key: command.sessionKey },
      command.operation,
      command.input,
    );
  }
}
