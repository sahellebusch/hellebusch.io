import { Inject, Injectable } from "@nestjs/common";
import type { ContractInput, WorkoutSuggestion } from "@house/contract";
import { Command } from "../../../../../shared/ddd/cqrs";
import { WorkoutService } from "../../services/workout.service";

export class SuggestWorkoutProgressionCommand extends Command<WorkoutSuggestion> {
  readonly seat: number;
  readonly input: ContractInput<"suggestProgression">;

  constructor(props: {
    seat: number;
    input: ContractInput<"suggestProgression">;
  }) {
    super();
    this.seat = props.seat;
    this.input = props.input;
  }
}

@Injectable()
export class SuggestWorkoutProgressionCommandHandler {
  constructor(
    @Inject(WorkoutService)
    private readonly workout: WorkoutService,
  ) {}

  execute(
    command: SuggestWorkoutProgressionCommand,
  ): Promise<WorkoutSuggestion> {
    return this.workout.suggestProgression(command.seat, command.input);
  }
}
