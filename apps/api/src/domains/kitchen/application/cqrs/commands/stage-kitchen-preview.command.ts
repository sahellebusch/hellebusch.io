import { Inject, Injectable } from "@nestjs/common";
import type { Input, Preview } from "@house/contract";
import { Command } from "../../../../../shared/ddd/cqrs";
import { KitchenService } from "../../services/kitchen.service";

export class StageKitchenPreviewCommand extends Command<Preview> {
  readonly seat: number;
  readonly sessionKey: string;
  readonly input: Input<"saveRecipe">;

  constructor(props: {
    seat: number;
    sessionKey: string;
    input: Input<"saveRecipe">;
  }) {
    super();
    this.seat = props.seat;
    this.sessionKey = props.sessionKey;
    this.input = props.input;
  }
}

@Injectable()
export class StageKitchenPreviewCommandHandler {
  constructor(
    @Inject(KitchenService)
    private readonly kitchen: KitchenService,
  ) {}

  execute(command: StageKitchenPreviewCommand): Promise<Preview> {
    return this.kitchen.saveRecipe(
      { seat: command.seat, key: command.sessionKey },
      command.input,
    );
  }
}
