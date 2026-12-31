import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { WorkoutService } from "../../services/workout.service";

export class ApplyWorkoutPreviewCommand extends Command<void> {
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
export class ApplyWorkoutPreviewCommandHandler {
  constructor(
    @Inject(WorkoutService)
    private readonly workout: WorkoutService,
  ) {}

  execute(command: ApplyWorkoutPreviewCommand): Promise<void> {
    return this.workout.applyStagedPreview(
      command.seat,
      command.expectedRevision,
      command.payload,
    );
  }
}
