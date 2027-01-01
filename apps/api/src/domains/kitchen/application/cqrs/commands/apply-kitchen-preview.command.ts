import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { KitchenService } from "../../services/kitchen.service";

export class ApplyKitchenPreviewCommand extends Command<void> {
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
export class ApplyKitchenPreviewCommandHandler {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  execute(command: ApplyKitchenPreviewCommand): Promise<void> {
    return this.kitchen.applyStagedPreview(
      command.seat,
      command.expectedRevision,
      command.payload,
    );
  }
}
