import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { ChoresService } from "../../services/chores.service";

export class ApplyChoresPreviewCommand extends Command<void> {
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
export class ApplyChoresPreviewCommandHandler {
  constructor(
    @Inject(ChoresService)
    private readonly chores: ChoresService,
  ) {}

  execute(command: ApplyChoresPreviewCommand): Promise<void> {
    return this.chores.applyStagedPreview(
      command.seat,
      command.expectedRevision,
      command.payload,
    );
  }
}
