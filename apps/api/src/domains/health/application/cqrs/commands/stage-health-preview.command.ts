import { Inject, Injectable } from "@nestjs/common";
import type { HealthOperation, Input, Preview } from "@house/contract";
import { Command } from "../../../../../shared/ddd/cqrs";
import { HealthService } from "../../services/health.service";

export class StageHealthPreviewCommand<
  K extends HealthOperation,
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
export class StageHealthPreviewCommandHandler {
  constructor(
    @Inject(HealthService)
    private readonly health: HealthService,
  ) {}

  execute<K extends HealthOperation>(
    command: StageHealthPreviewCommand<K>,
  ): Promise<Preview> {
    return this.health.stageOperation(
      { seat: command.seat, key: command.sessionKey },
      command.operation,
      command.input,
    );
  }
}
