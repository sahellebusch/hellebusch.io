CREATE TABLE "workout_activity_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"performed_on" text NOT NULL,
	"duration_seconds" integer,
	"metrics" jsonb,
	"note" text,
	"created_at" text NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "workout_activity_logs_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "workout_activity_logs_seat_check" CHECK ("workout_activity_logs"."seat" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "workout_exercises" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"default_sets" integer,
	"default_reps" integer,
	"default_load" double precision,
	"load_unit" text,
	"rest_seconds" integer,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "workout_exercises_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "workout_exercises_seat_check" CHECK ("workout_exercises"."seat" in (1, 2)),
	CONSTRAINT "workout_exercises_revision_check" CHECK ("workout_exercises"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "workout_history" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"kind" text NOT NULL,
	"at" text NOT NULL,
	"summary" text NOT NULL,
	"exercise_id" text,
	"routine_id" text,
	"session_id" text,
	"activity_id" text,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "workout_history_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "workout_history_seat_check" CHECK ("workout_history"."seat" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "workout_personal_records" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"kind" text NOT NULL,
	"exercise_id" text,
	"session_id" text NOT NULL,
	"value" double precision NOT NULL,
	"achieved_at" text NOT NULL,
	CONSTRAINT "workout_personal_records_seat_check" CHECK ("workout_personal_records"."seat" in (1, 2)),
	CONSTRAINT "workout_personal_records_kind_check" CHECK ("workout_personal_records"."kind" in ('exercise_volume', 'session_volume'))
);
--> statement-breakpoint
CREATE TABLE "workout_preferences" (
	"seat" integer PRIMARY KEY NOT NULL,
	"default_rest_seconds" integer DEFAULT 90 NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "workout_preferences_seat_check" CHECK ("workout_preferences"."seat" in (1, 2)),
	CONSTRAINT "workout_preferences_rest_check" CHECK ("workout_preferences"."default_rest_seconds" >= 15 and "workout_preferences"."default_rest_seconds" <= 600),
	CONSTRAINT "workout_preferences_revision_check" CHECK ("workout_preferences"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "workout_progression_suggestions" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"routine_id" text NOT NULL,
	"session_id" text,
	"history_summary" jsonb NOT NULL,
	"suggested_exercises" jsonb NOT NULL,
	"status" text NOT NULL,
	"created_at" text NOT NULL,
	"expires_at" text NOT NULL,
	CONSTRAINT "workout_progression_suggestions_seat_check" CHECK ("workout_progression_suggestions"."seat" in (1, 2)),
	CONSTRAINT "workout_progression_suggestions_status_check" CHECK ("workout_progression_suggestions"."status" in ('pending', 'accepted', 'discarded', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "workout_routine_exercises" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"routine_id" text NOT NULL,
	"group_id" text NOT NULL,
	"exercise_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"planned_warmup_sets" integer DEFAULT 0 NOT NULL,
	"planned_sets" integer NOT NULL,
	"planned_reps" integer NOT NULL,
	"planned_load" double precision NOT NULL,
	"load_unit" text NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "workout_routine_exercises_seat_check" CHECK ("workout_routine_exercises"."seat" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "workout_routine_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"routine_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"kind" text NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "workout_routine_groups_seat_check" CHECK ("workout_routine_groups"."seat" in (1, 2)),
	CONSTRAINT "workout_routine_groups_kind_check" CHECK ("workout_routine_groups"."kind" in ('straight', 'superset'))
);
--> statement-breakpoint
CREATE TABLE "workout_routines" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"weekdays" jsonb NOT NULL,
	"times" jsonb NOT NULL,
	"start_date" text,
	"end_date" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "workout_routines_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "workout_routines_seat_check" CHECK ("workout_routines"."seat" in (1, 2)),
	CONSTRAINT "workout_routines_revision_check" CHECK ("workout_routines"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "workout_session_exercises" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"session_id" text NOT NULL,
	"group_id" text NOT NULL,
	"exercise_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"planned_warmup_sets" integer DEFAULT 0 NOT NULL,
	"planned_sets" integer NOT NULL,
	"planned_reps" integer NOT NULL,
	"planned_load" double precision NOT NULL,
	"load_unit" text NOT NULL,
	"rest_seconds" integer,
	"source" text NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "workout_session_exercises_seat_check" CHECK ("workout_session_exercises"."seat" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "workout_session_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"session_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"kind" text NOT NULL,
	"source" text NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "workout_session_groups_seat_check" CHECK ("workout_session_groups"."seat" in (1, 2)),
	CONSTRAINT "workout_session_groups_kind_check" CHECK ("workout_session_groups"."kind" in ('straight', 'superset'))
);
--> statement-breakpoint
CREATE TABLE "workout_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"routine_id" text NOT NULL,
	"routine_name" text NOT NULL,
	"due_on" text NOT NULL,
	"time" text NOT NULL,
	"status" text NOT NULL,
	"started_at" text,
	"finalized_at" text,
	"suggestion_id" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "workout_sessions_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "workout_sessions_seat_check" CHECK ("workout_sessions"."seat" in (1, 2)),
	CONSTRAINT "workout_sessions_status_check" CHECK ("workout_sessions"."status" in ('due', 'suggested', 'in_progress', 'done', 'skipped', 'missed')),
	CONSTRAINT "workout_sessions_revision_check" CHECK ("workout_sessions"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "workout_set_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"session_id" text NOT NULL,
	"group_id" text NOT NULL,
	"exercise_id" text NOT NULL,
	"set_index" integer NOT NULL,
	"set_kind" text NOT NULL,
	"reps" integer NOT NULL,
	"load" double precision NOT NULL,
	"load_unit" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"logged_at" text NOT NULL,
	"corrects_log_id" text,
	"voided_at" text,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "workout_set_logs_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "workout_set_logs_seat_check" CHECK ("workout_set_logs"."seat" in (1, 2)),
	CONSTRAINT "workout_set_logs_kind_check" CHECK ("workout_set_logs"."set_kind" in ('warmup', 'working'))
);
--> statement-breakpoint
ALTER TABLE "workout_activity_logs" ADD CONSTRAINT "workout_activity_logs_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_history" ADD CONSTRAINT "workout_history_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_personal_records" ADD CONSTRAINT "workout_personal_records_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_personal_records" ADD CONSTRAINT "workout_personal_records_exercise_id_workout_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."workout_exercises"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_personal_records" ADD CONSTRAINT "workout_personal_records_session_id_workout_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."workout_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_preferences" ADD CONSTRAINT "workout_preferences_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_progression_suggestions" ADD CONSTRAINT "workout_progression_suggestions_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_progression_suggestions" ADD CONSTRAINT "workout_progression_suggestions_routine_id_workout_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."workout_routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD CONSTRAINT "workout_routine_exercises_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD CONSTRAINT "workout_routine_exercises_routine_id_workout_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."workout_routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD CONSTRAINT "workout_routine_exercises_group_id_workout_routine_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."workout_routine_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_routine_exercises" ADD CONSTRAINT "workout_routine_exercises_exercise_id_workout_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."workout_exercises"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_routine_groups" ADD CONSTRAINT "workout_routine_groups_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_routine_groups" ADD CONSTRAINT "workout_routine_groups_routine_id_workout_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."workout_routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_routines" ADD CONSTRAINT "workout_routines_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD CONSTRAINT "workout_session_exercises_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD CONSTRAINT "workout_session_exercises_session_id_workout_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."workout_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD CONSTRAINT "workout_session_exercises_group_id_workout_session_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."workout_session_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_session_exercises" ADD CONSTRAINT "workout_session_exercises_exercise_id_workout_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."workout_exercises"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_session_groups" ADD CONSTRAINT "workout_session_groups_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_session_groups" ADD CONSTRAINT "workout_session_groups_session_id_workout_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."workout_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_routine_id_workout_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."workout_routines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_suggestion_id_workout_progression_suggestions_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."workout_progression_suggestions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_set_logs" ADD CONSTRAINT "workout_set_logs_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_set_logs" ADD CONSTRAINT "workout_set_logs_session_id_workout_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."workout_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_set_logs" ADD CONSTRAINT "workout_set_logs_group_id_workout_session_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."workout_session_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_set_logs" ADD CONSTRAINT "workout_set_logs_exercise_id_workout_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."workout_exercises"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workout_activity_logs_seat_date_idx" ON "workout_activity_logs" USING btree ("seat","performed_on");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_exercises_seat_name_key_idx" ON "workout_exercises" USING btree ("seat","name_key");--> statement-breakpoint
CREATE INDEX "workout_history_seat_seq_idx" ON "workout_history" USING btree ("seat","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_personal_records_exercise_idx" ON "workout_personal_records" USING btree ("seat","kind","exercise_id") WHERE "workout_personal_records"."exercise_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "workout_personal_records_session_idx" ON "workout_personal_records" USING btree ("seat","kind") WHERE "workout_personal_records"."exercise_id" is null;--> statement-breakpoint
CREATE INDEX "workout_progression_suggestions_seat_routine_idx" ON "workout_progression_suggestions" USING btree ("seat","routine_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_routine_exercises_group_exercise_idx" ON "workout_routine_exercises" USING btree ("group_id","exercise_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_routine_exercises_group_sort_idx" ON "workout_routine_exercises" USING btree ("group_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_routine_groups_routine_sort_idx" ON "workout_routine_groups" USING btree ("routine_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_routines_seat_name_key_idx" ON "workout_routines" USING btree ("seat","name_key");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_session_exercises_group_exercise_idx" ON "workout_session_exercises" USING btree ("group_id","exercise_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_session_exercises_group_sort_idx" ON "workout_session_exercises" USING btree ("group_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_session_groups_session_sort_idx" ON "workout_session_groups" USING btree ("session_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_sessions_slot_idx" ON "workout_sessions" USING btree ("seat","routine_id","due_on","time");--> statement-breakpoint
CREATE INDEX "workout_sessions_seat_due_idx" ON "workout_sessions" USING btree ("seat","due_on");--> statement-breakpoint
CREATE INDEX "workout_set_logs_session_idx" ON "workout_set_logs" USING btree ("session_id","seq");