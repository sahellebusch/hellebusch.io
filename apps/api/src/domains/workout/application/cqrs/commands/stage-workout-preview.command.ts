import { Inject, Injectable } from "@nestjs/common";
import type { Input, Preview } from "@house/contract";
import { Command } from "../../../../../shared/ddd/cqrs";
import { WorkoutService } from "../../services/workout.service";

export class StageWorkoutPreviewCommand extends Command<Preview> {
  readonly seat: number;
  readonly sessionKey: string;
  readonly operation:
    "saveExercise" | "saveRoutine" | "updateWorkoutPreferences";
  readonly input:
    | Input<"saveExercise">
    | Input<"saveRoutine">
    | Input<"updateWorkoutPreferences">;

  constructor(props: {
    seat: number;
    sessionKey: string;
    operation: "saveExercise" | "saveRoutine" | "updateWorkoutPreferences";
    input:
      | Input<"saveExercise">
      | Input<"saveRoutine">
      | Input<"updateWorkoutPreferences">;
  }) {
    super();
    this.seat = props.seat;
    this.sessionKey = props.sessionKey;
    this.operation = props.operation;
    this.input = props.input;
  }
}

@Injectable()
export class StageWorkoutPreviewCommandHandler {
  constructor(
    @Inject(WorkoutService)
    private readonly workout: WorkoutService,
  ) {}

  execute(command: StageWorkoutPreviewCommand): Promise<Preview> {
    return this.workout.stageOperation(
      { seat: command.seat, key: command.sessionKey },
      command.operation,
      command.input,
    );
  }
}
