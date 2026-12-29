ALTER TABLE "workout_routine_exercises" ALTER COLUMN "planned_reps" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ALTER COLUMN "planned_reps" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_set_logs" ALTER COLUMN "reps" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD COLUMN "default_hold_seconds" integer;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD COLUMN "effort_kind" text DEFAULT 'reps' NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD COLUMN "planned_hold_seconds" integer;--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD COLUMN "effort_kind" text DEFAULT 'reps' NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD COLUMN "until_failure" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD COLUMN "planned_hold_seconds" integer;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD COLUMN "effort_kind" text DEFAULT 'reps' NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD COLUMN "until_failure" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_set_logs" ADD COLUMN "hold_seconds" integer;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_effort_kind_check" CHECK ("workout_exercises"."effort_kind" in ('reps', 'hold'));--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD CONSTRAINT "workout_routine_exercises_effort_kind_check" CHECK ("workout_routine_exercises"."effort_kind" in ('reps', 'hold'));--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD CONSTRAINT "workout_routine_exercises_target_check" CHECK ((
        "workout_routine_exercises"."until_failure" = true
        and "workout_routine_exercises"."planned_reps" is null
        and "workout_routine_exercises"."planned_hold_seconds" is null
      ) or (
        "workout_routine_exercises"."until_failure" = false
        and "workout_routine_exercises"."effort_kind" = 'reps'
        and "workout_routine_exercises"."planned_reps" is not null
        and "workout_routine_exercises"."planned_hold_seconds" is null
      ) or (
        "workout_routine_exercises"."until_failure" = false
        and "workout_routine_exercises"."effort_kind" = 'hold'
        and "workout_routine_exercises"."planned_hold_seconds" is not null
        and "workout_routine_exercises"."planned_reps" is null
      ));--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD CONSTRAINT "workout_session_exercises_effort_kind_check" CHECK ("workout_session_exercises"."effort_kind" in ('reps', 'hold'));--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD CONSTRAINT "workout_session_exercises_target_check" CHECK ((
        "workout_session_exercises"."until_failure" = true
        and "workout_session_exercises"."planned_reps" is null
        and "workout_session_exercises"."planned_hold_seconds" is null
      ) or (
        "workout_session_exercises"."until_failure" = false
        and "workout_session_exercises"."effort_kind" = 'reps'
        and "workout_session_exercises"."planned_reps" is not null
        and "workout_session_exercises"."planned_hold_seconds" is null
      ) or (
        "workout_session_exercises"."until_failure" = false
        and "workout_session_exercises"."effort_kind" = 'hold'
        and "workout_session_exercises"."planned_hold_seconds" is not null
        and "workout_session_exercises"."planned_reps" is null
      ));--> statement-breakpoint
ALTER TABLE "workout_set_logs" ADD CONSTRAINT "workout_set_logs_effort_check" CHECK ((
        "workout_set_logs"."reps" is not null and "workout_set_logs"."hold_seconds" is null
      ) or (
        "workout_set_logs"."reps" is null and "workout_set_logs"."hold_seconds" is not null
      ));