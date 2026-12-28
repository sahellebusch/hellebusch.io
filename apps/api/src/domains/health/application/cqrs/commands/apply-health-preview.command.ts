import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { HealthService } from "../../services/health.service";

export class ApplyHealthPreviewCommand extends Command<void> {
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
export class ApplyHealthPreviewCommandHandler {
  constructor(
    @Inject(HealthService)
    private readonly health: HealthService,
  ) {}

  execute(command: ApplyHealthPreviewCommand): Promise<void> {
    return this.health.applyStagedPreview(
      command.seat,
      command.expectedRevision,
      command.payload,
    );
  }
}
