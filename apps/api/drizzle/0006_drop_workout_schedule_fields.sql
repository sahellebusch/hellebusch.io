ALTER TABLE "workout_routines" RENAME COLUMN "times_per_week" TO "days_per_week";--> statement-breakpoint
ALTER TABLE "workout_sessions" RENAME COLUMN "due_on" TO "performed_on";--> statement-breakpoint
DELETE FROM "workout_sessions" WHERE "status" NOT IN ('in_progress', 'done');--> statement-breakpoint
ALTER TABLE "workout_routines" DROP CONSTRAINT "workout_routines_times_per_week_check";--> statement-breakpoint
ALTER TABLE "workout_sessions" DROP CONSTRAINT "workout_sessions_status_check";--> statement-breakpoint
DROP INDEX "workout_sessions_slot_idx";--> statement-breakpoint
DROP INDEX "workout_sessions_seat_due_idx";--> statement-breakpoint
CREATE INDEX "workout_sessions_seat_performed_idx" ON "workout_sessions" USING btree ("seat","performed_on");--> statement-breakpoint
ALTER TABLE "workout_routines" DROP COLUMN "times";--> statement-breakpoint
ALTER TABLE "workout_routines" DROP COLUMN "start_date";--> statement-breakpoint
ALTER TABLE "workout_routines" DROP COLUMN "end_date";--> statement-breakpoint
ALTER TABLE "workout_sessions" DROP COLUMN "time";--> statement-breakpoint
ALTER TABLE "workout_routines" ADD CONSTRAINT "workout_routines_days_per_week_check" CHECK ("workout_routines"."days_per_week" >= 1 and "workout_routines"."days_per_week" <= 7);--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_status_check" CHECK ("workout_sessions"."status" in ('in_progress', 'done'));