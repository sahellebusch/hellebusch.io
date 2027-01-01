ALTER TABLE "workout_sessions" DROP CONSTRAINT "workout_sessions_suggestion_id_workout_progression_suggestions_id_fk";--> statement-breakpoint
ALTER TABLE "workout_sessions" DROP COLUMN "suggestion_id";--> statement-breakpoint
DROP TABLE "workout_progression_suggestions";
