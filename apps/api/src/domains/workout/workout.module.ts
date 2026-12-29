import { Module, type DynamicModule } from "@nestjs/common";
import { PreviewsModule } from "../previews/previews.module";
import { SettingsModule } from "../settings/settings.module";
import { WorkoutOrpcController } from "./application/controllers/workout.orpc.controller";
import { ApplyWorkoutPreviewCommandHandler } from "./application/cqrs/commands/apply-workout-preview.command";
import { StageWorkoutPreviewCommandHandler } from "./application/cqrs/commands/stage-workout-preview.command";
import { GetWorkoutFactsQueryHandler } from "./application/cqrs/queries/get-workout-facts.query";
import { SuggestWorkoutProgressionQueryHandler } from "./application/cqrs/queries/suggest-workout-progression.query";
import { WorkoutService } from "./application/services/workout.service";
import { WorkoutRepositoryPort } from "./domain/ports/workout-repository.port";
import { WorkoutSuggestionPort } from "./domain/ports/workout-suggestion.port";
import { WorkoutCalendarDomainService } from "./domain/services/workout-calendar.service";
import { WorkoutEffortDomainService } from "./domain/services/workout-effort.service";
import { WorkoutConfigurationDomainService } from "./domain/services/workout-configuration.service";
import { WorkoutRecapDomainService } from "./domain/services/workout-recap.service";
import { WorkoutSuggestionDomainService } from "./domain/services/workout-suggestion.service";
import { WorkoutVolumeDomainService } from "./domain/services/workout-volume.service";
import { DrizzleWorkoutAdapter } from "./infra/adapters/drizzle-workout.adapter";
import { XaiWorkoutSuggestionAdapter } from "./infra/adapters/xai-workout-suggestion.adapter";

const workoutProviders = [
  WorkoutCalendarDomainService,
  WorkoutConfigurationDomainService,
  WorkoutEffortDomainService,
  WorkoutVolumeDomainService,
  WorkoutSuggestionDomainService,
  WorkoutRecapDomainService,
  {
    provide: WorkoutRepositoryPort,
    useClass: DrizzleWorkoutAdapter,
  },
  WorkoutService,
  StageWorkoutPreviewCommandHandler,
  ApplyWorkoutPreviewCommandHandler,
  GetWorkoutFactsQueryHandler,
  SuggestWorkoutProgressionQueryHandler,
];

const workoutExports = [
  StageWorkoutPreviewCommandHandler,
  ApplyWorkoutPreviewCommandHandler,
  GetWorkoutFactsQueryHandler,
  SuggestWorkoutProgressionQueryHandler,
];

@Module({
  imports: [SettingsModule, PreviewsModule],
  controllers: [WorkoutOrpcController],
  providers: [
    ...workoutProviders,
    {
      provide: WorkoutSuggestionPort,
      useClass: XaiWorkoutSuggestionAdapter,
    },
  ],
  exports: workoutExports,
})
export class WorkoutModule {}

export function registerWorkoutModule(
  suggestions?: WorkoutSuggestionPort,
): DynamicModule {
  return {
    module: WorkoutModule,
    imports: [SettingsModule, PreviewsModule],
    controllers: [WorkoutOrpcController],
    providers: [
      ...workoutProviders,
      {
        provide: WorkoutSuggestionPort,
        useValue: suggestions ?? new XaiWorkoutSuggestionAdapter(),
      },
    ],
    exports: workoutExports,
  };
}
