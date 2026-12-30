import { Module, type DynamicModule } from "@nestjs/common";
import { PreviewsModule } from "../previews/previews.module";
import { SettingsModule } from "../settings/settings.module";
import { WorkoutOrpcController } from "./application/controllers/workout.orpc.controller";
import { ApplyWorkoutPreviewCommandHandler } from "./application/cqrs/commands/apply-workout-preview.command";
import { StageWorkoutPreviewCommandHandler } from "./application/cqrs/commands/stage-workout-preview.command";
import { GetWorkoutFactsQueryHandler } from "./application/cqrs/queries/get-workout-facts.query";
import { WorkoutService } from "./application/services/workout.service";
import { WorkoutActivityRepositoryPort } from "./domain/ports/workout-activity-repository.port";
import { WorkoutExerciseRepositoryPort } from "./domain/ports/workout-exercise-repository.port";
import { WorkoutHistoryRepositoryPort } from "./domain/ports/workout-history-repository.port";
import { WorkoutPersonalRecordRepositoryPort } from "./domain/ports/workout-personal-record-repository.port";
import { WorkoutPreferencesRepositoryPort } from "./domain/ports/workout-preferences-repository.port";
import { WorkoutRoutineRepositoryPort } from "./domain/ports/workout-routine-repository.port";
import { WorkoutSessionRepositoryPort } from "./domain/ports/workout-session-repository.port";
import { WorkoutSuggestionPort } from "./domain/ports/workout-suggestion.port";
import { WorkoutSuggestionRepositoryPort } from "./domain/ports/workout-suggestion-repository.port";
import { WorkoutUnitOfWorkPort } from "./domain/ports/workout-unit-of-work.port";
import { WorkoutCalendarDomainService } from "./domain/services/workout-calendar.service";
import { WorkoutEffortDomainService } from "./domain/services/workout-effort.service";
import { WorkoutConfigurationDomainService } from "./domain/services/workout-configuration.service";
import { WorkoutRecapDomainService } from "./domain/services/workout-recap.service";
import { WorkoutSuggestionDomainService } from "./domain/services/workout-suggestion.service";
import { WorkoutVolumeDomainService } from "./domain/services/workout-volume.service";
import { DrizzleWorkoutActivityAdapter } from "./infra/adapters/drizzle-workout-activity.adapter";
import { DrizzleWorkoutExerciseAdapter } from "./infra/adapters/drizzle-workout-exercise.adapter";
import { DrizzleWorkoutHistoryAdapter } from "./infra/adapters/drizzle-workout-history.adapter";
import { DrizzleWorkoutPersonalRecordAdapter } from "./infra/adapters/drizzle-workout-personal-record.adapter";
import { DrizzleWorkoutPreferencesAdapter } from "./infra/adapters/drizzle-workout-preferences.adapter";
import { DrizzleWorkoutRoutineAdapter } from "./infra/adapters/drizzle-workout-routine.adapter";
import { DrizzleWorkoutSessionAdapter } from "./infra/adapters/drizzle-workout-session.adapter";
import { DrizzleWorkoutSuggestionAdapter } from "./infra/adapters/drizzle-workout-suggestion.adapter";
import { DrizzleWorkoutUnitOfWorkAdapter } from "./infra/adapters/drizzle-workout-unit-of-work.adapter";
import { XaiWorkoutSuggestionAdapter } from "./infra/adapters/xai-workout-suggestion.adapter";

function workoutPersistenceProviders() {
  return [
    {
      provide: WorkoutPreferencesRepositoryPort,
      useClass: DrizzleWorkoutPreferencesAdapter,
    },
    {
      provide: WorkoutExerciseRepositoryPort,
      useClass: DrizzleWorkoutExerciseAdapter,
    },
    {
      provide: WorkoutRoutineRepositoryPort,
      useClass: DrizzleWorkoutRoutineAdapter,
    },
    {
      provide: WorkoutSessionRepositoryPort,
      useClass: DrizzleWorkoutSessionAdapter,
    },
    {
      provide: WorkoutSuggestionRepositoryPort,
      useClass: DrizzleWorkoutSuggestionAdapter,
    },
    {
      provide: WorkoutActivityRepositoryPort,
      useClass: DrizzleWorkoutActivityAdapter,
    },
    {
      provide: WorkoutPersonalRecordRepositoryPort,
      useClass: DrizzleWorkoutPersonalRecordAdapter,
    },
    {
      provide: WorkoutHistoryRepositoryPort,
      useClass: DrizzleWorkoutHistoryAdapter,
    },
    {
      provide: WorkoutUnitOfWorkPort,
      useClass: DrizzleWorkoutUnitOfWorkAdapter,
    },
  ];
}

const workoutProviders = [
  WorkoutCalendarDomainService,
  WorkoutConfigurationDomainService,
  WorkoutEffortDomainService,
  WorkoutVolumeDomainService,
  WorkoutSuggestionDomainService,
  WorkoutRecapDomainService,
  ...workoutPersistenceProviders(),
  WorkoutService,
  StageWorkoutPreviewCommandHandler,
  ApplyWorkoutPreviewCommandHandler,
  GetWorkoutFactsQueryHandler,
];

const workoutExports = [
  StageWorkoutPreviewCommandHandler,
  ApplyWorkoutPreviewCommandHandler,
  GetWorkoutFactsQueryHandler,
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
