import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import {
  workoutOperations,
  type Input,
  type WorkoutOperation,
} from "@house/contract";
import {
  StageWorkoutPreviewCommand,
  StageWorkoutPreviewCommandHandler,
} from "../../../workout/application/cqrs/commands/stage-workout-preview.command";
import {
  GetWorkoutFactsQuery,
  GetWorkoutFactsQueryHandler,
} from "../../../workout/application/cqrs/queries/get-workout-facts.query";
import {
  SuggestWorkoutProgressionQuery,
  SuggestWorkoutProgressionQueryHandler,
} from "../../../workout/application/cqrs/queries/suggest-workout-progression.query";
import { chatInputSchema } from "./chat-input-schema";
import {
  ChatTool,
  type ChatToolProvider,
  type ChatToolScope,
} from "./chat-tool.decorator";

const WORKOUT_TOOL_DESCRIPTIONS: Record<WorkoutOperation, string> = {
  saveExercise:
    "Preview a saved gym exercise for my library. Persist the name so it can be picked again. effortKind is reps or hold. Hold exercises use defaultHoldSeconds. No form advice.",
  saveRoutine:
    "Preview a named workout routine with a weekly goal and exercises. Use daysPerWeek such as 3 for a goal of three sessions that week. Each exercise needs plannedSets plus plannedReps or plannedHoldSeconds, unless untilFailure is true. Loads are optional; the first session can log them as you go. A superset groups two or more exercises. Warm-up sets are separate from working sets. Unknown exercise names are saved to the library. Never invent a hold time or failure target.",
  updateWorkoutPreferences:
    "Preview my default rest countdown in seconds between sets.",
  getWorkoutFacts:
    "Read one part of my saved workouts: exercises, routines, today, history, or the weekly recap numbers. This never writes.",
  suggestProgression:
    "Generate volume suggestions for a saved routine from numeric history. This does not start the workout. The person reviews and accepts in the Workouts screens.",
};

@ChatTool()
export class WorkoutTool implements ChatToolProvider {
  constructor(
    @Inject(StageWorkoutPreviewCommandHandler)
    private readonly stageWorkout: StageWorkoutPreviewCommandHandler,
    @Inject(GetWorkoutFactsQueryHandler)
    private readonly getWorkoutFacts: GetWorkoutFactsQueryHandler,
    @Inject(SuggestWorkoutProgressionQueryHandler)
    private readonly suggestProgression: SuggestWorkoutProgressionQueryHandler,
  ) {}

  buildToolSet(scope: ChatToolScope): ToolSet {
    const tools: ToolSet = Object.create(null);
    for (const operation of Object.keys(
      workoutOperations,
    ) as WorkoutOperation[]) {
      const schema = workoutOperations[operation]["~orpc"];
      tools[operation] = dynamicTool({
        description: WORKOUT_TOOL_DESCRIPTIONS[operation],
        inputSchema: chatInputSchema(schema.inputSchema!),
        execute: async (input) => {
          const parsed = schema.inputSchema!.parse(input);
          if (operation === "getWorkoutFacts") {
            return schema.outputSchema!.parse(
              await this.getWorkoutFacts.execute(
                new GetWorkoutFactsQuery({
                  seat: scope.seat,
                  input: parsed as Input<"getWorkoutFacts">,
                }),
              ),
            );
          }
          if (operation === "suggestProgression") {
            return schema.outputSchema!.parse(
              await this.suggestProgression.execute(
                new SuggestWorkoutProgressionQuery({
                  seat: scope.seat,
                  input: parsed as Input<"suggestProgression">,
                }),
              ),
            );
          }
          const preview = await this.stageWorkout.execute(
            new StageWorkoutPreviewCommand({
              seat: scope.seat,
              sessionKey: scope.key,
              operation,
              input: parsed as
                | Input<"saveExercise">
                | Input<"saveRoutine">
                | Input<"updateWorkoutPreferences">,
            }),
          );
          return schema.outputSchema!.parse(preview);
        },
      });
    }
    return tools;
  }
}
