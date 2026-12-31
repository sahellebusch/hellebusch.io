import { Inject, Injectable } from "@nestjs/common";
import type { Input, WorkoutFacts } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { WorkoutService } from "../../services/workout.service";

export class GetWorkoutFactsQuery extends Query<WorkoutFacts> {
  readonly seat: number;
  readonly input: Input<"getWorkoutFacts">;

  constructor(props: { seat: number; input: Input<"getWorkoutFacts"> }) {
    super();
    this.seat = props.seat;
    this.input = props.input;
  }
}

@Injectable()
export class GetWorkoutFactsQueryHandler {
  constructor(
    @Inject(WorkoutService)
    private readonly workout: WorkoutService,
  ) {}

  execute(query: GetWorkoutFactsQuery): Promise<WorkoutFacts> {
    return this.workout.getFacts(query.seat, query.input);
  }
}
