ALTER TABLE "workout_routine_exercises" ALTER COLUMN "planned_load" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ALTER COLUMN "planned_load" DROP NOT NULL;