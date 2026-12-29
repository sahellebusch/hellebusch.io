import { Inject, Injectable } from "@nestjs/common";
import type { Input, WorkoutSuggestion } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { WorkoutService } from "../../services/workout.service";

export class SuggestWorkoutProgressionQuery extends Query<WorkoutSuggestion> {
  readonly seat: number;
  readonly input: Input<"suggestProgression">;

  constructor(props: { seat: number; input: Input<"suggestProgression"> }) {
    super();
    this.seat = props.seat;
    this.input = props.input;
  }
}

@Injectable()
export class SuggestWorkoutProgressionQueryHandler {
  constructor(
    @Inject(WorkoutService)
    private readonly workout: WorkoutService,
  ) {}

  execute(query: SuggestWorkoutProgressionQuery): Promise<WorkoutSuggestion> {
    return this.workout.suggestProgression(query.seat, query.input);
  }
}
