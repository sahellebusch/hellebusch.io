import { Inject, Injectable } from "@nestjs/common";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import {
  type WorkoutRepositories,
  WorkoutUnitOfWorkPort,
} from "../../domain/ports/workout-unit-of-work.port";
import { DrizzleWorkoutActivityAdapter } from "./drizzle-workout-activity.adapter";
import { DrizzleWorkoutExerciseAdapter } from "./drizzle-workout-exercise.adapter";
import { DrizzleWorkoutHistoryAdapter } from "./drizzle-workout-history.adapter";
import { DrizzleWorkoutPersonalRecordAdapter } from "./drizzle-workout-personal-record.adapter";
import { DrizzleWorkoutPreferencesAdapter } from "./drizzle-workout-preferences.adapter";
import { DrizzleWorkoutRoutineAdapter } from "./drizzle-workout-routine.adapter";
import { DrizzleWorkoutSessionAdapter } from "./drizzle-workout-session.adapter";
import { DrizzleWorkoutSuggestionAdapter } from "./drizzle-workout-suggestion.adapter";
import type { WorkoutExecutor } from "./workout-db";

@Injectable()
export class DrizzleWorkoutUnitOfWorkAdapter extends WorkoutUnitOfWorkPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  run<T>(work: (repos: WorkoutRepositories) => Promise<T>): Promise<T> {
    return this.database.db.transaction((tx) => work(this.repos(tx)));
  }

  private repos(db: WorkoutExecutor): WorkoutRepositories {
    return {
      preferences: new DrizzleWorkoutPreferencesAdapter(this.database).using(
        db,
      ),
      exercises: new DrizzleWorkoutExerciseAdapter(this.database).using(db),
      routines: new DrizzleWorkoutRoutineAdapter(this.database).using(db),
      sessions: new DrizzleWorkoutSessionAdapter(this.database).using(db),
      suggestions: new DrizzleWorkoutSuggestionAdapter(this.database).using(db),
      activities: new DrizzleWorkoutActivityAdapter(this.database).using(db),
      records: new DrizzleWorkoutPersonalRecordAdapter(this.database).using(db),
      history: new DrizzleWorkoutHistoryAdapter(this.database).using(db),
    };
  }
}
