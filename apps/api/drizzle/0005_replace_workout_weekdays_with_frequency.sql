ALTER TABLE "workout_routines" ADD COLUMN "times_per_week" integer;--> statement-breakpoint
UPDATE "workout_routines" SET "times_per_week" = GREATEST(1, LEAST(7, jsonb_array_length("weekdays")));--> statement-breakpoint
ALTER TABLE "workout_routines" ALTER COLUMN "times_per_week" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_routines" DROP COLUMN "weekdays";--> statement-breakpoint
ALTER TABLE "workout_routines" ADD CONSTRAINT "workout_routines_times_per_week_check" CHECK ("workout_routines"."times_per_week" >= 1 and "workout_routines"."times_per_week" <= 7);