CREATE TABLE "health_cycles" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"item_id" text,
	"times" jsonb NOT NULL,
	"pattern" jsonb NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text,
	"window_on" integer,
	"window_off" integer,
	"dose" double precision,
	"unit" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "health_cycles_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "health_cycles_kind_check" CHECK ("health_cycles"."kind" in ('peptide', 'supplement')),
	CONSTRAINT "health_cycles_revision_check" CHECK ("health_cycles"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "health_dose_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"mix_id" text,
	"cycle_name" text,
	"occurrence_id" text,
	"status" text NOT NULL,
	"amount" double precision,
	"unit" text,
	"logged_at" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"corrects_log_id" text,
	"voided_at" text,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "health_dose_logs_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "health_dose_logs_kind_check" CHECK ("health_dose_logs"."kind" in ('peptide', 'supplement'))
);
--> statement-breakpoint
CREATE TABLE "health_history" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"regimen" text NOT NULL,
	"kind" text NOT NULL,
	"at" text NOT NULL,
	"summary" text NOT NULL,
	"item_id" text,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "health_history_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "health_history_regimen_check" CHECK ("health_history"."regimen" in ('peptide', 'supplement'))
);
--> statement-breakpoint
CREATE TABLE "health_items" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"default_amount" double precision NOT NULL,
	"unit" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "health_items_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "health_items_kind_check" CHECK ("health_items"."kind" in ('peptide', 'supplement')),
	CONSTRAINT "health_items_revision_check" CHECK ("health_items"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "health_mixes" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"item_id" text NOT NULL,
	"vial_mg" double precision NOT NULL,
	"diluent_ml" double precision NOT NULL,
	"mixed_at" text NOT NULL,
	"beyond_use_on" text,
	"depleted_at" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "health_mixes_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "health_mixes_revision_check" CHECK ("health_mixes"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "health_occurrences" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"kind" text NOT NULL,
	"cycle_name" text NOT NULL,
	"item_id" text,
	"due_on" text NOT NULL,
	"time" text NOT NULL,
	"amount" double precision,
	"unit" text,
	"status" text NOT NULL,
	CONSTRAINT "health_occurrences_kind_check" CHECK ("health_occurrences"."kind" in ('peptide', 'supplement'))
);
--> statement-breakpoint
CREATE TABLE "member_settings" (
	"seat" integer PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"time_zone" text NOT NULL,
	"clock" text NOT NULL,
	"dose_due" boolean DEFAULT true NOT NULL,
	"dose_missed" boolean DEFAULT false NOT NULL,
	"cycle_ending" boolean DEFAULT true NOT NULL,
	"cycle_off" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "member_settings_revision_check" CHECK ("member_settings"."revision" >= 0),
	CONSTRAINT "member_settings_clock_check" CHECK ("member_settings"."clock" in ('12h', '24h'))
);
--> statement-breakpoint
CREATE TABLE "members" (
	"seat" integer PRIMARY KEY NOT NULL,
	"password" text NOT NULL,
	CONSTRAINT "members_seat_check" CHECK ("members"."seat" in (1, 2))
);
--> statement-breakpoint
ALTER TABLE "health_cycles" ADD CONSTRAINT "health_cycles_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_cycles" ADD CONSTRAINT "health_cycles_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_dose_logs" ADD CONSTRAINT "health_dose_logs_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_dose_logs" ADD CONSTRAINT "health_dose_logs_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_dose_logs" ADD CONSTRAINT "health_dose_logs_mix_id_health_mixes_id_fk" FOREIGN KEY ("mix_id") REFERENCES "public"."health_mixes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_dose_logs" ADD CONSTRAINT "health_dose_logs_occurrence_id_health_occurrences_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."health_occurrences"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_history" ADD CONSTRAINT "health_history_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_history" ADD CONSTRAINT "health_history_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_items" ADD CONSTRAINT "health_items_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_mixes" ADD CONSTRAINT "health_mixes_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_mixes" ADD CONSTRAINT "health_mixes_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_occurrences" ADD CONSTRAINT "health_occurrences_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_occurrences" ADD CONSTRAINT "health_occurrences_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_settings" ADD CONSTRAINT "member_settings_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "health_cycles_seat_kind_name_key_idx" ON "health_cycles" USING btree ("seat","kind","name_key");--> statement-breakpoint
CREATE INDEX "health_dose_logs_seat_kind_seq_idx" ON "health_dose_logs" USING btree ("seat","kind","seq");--> statement-breakpoint
CREATE INDEX "health_dose_logs_mix_idx" ON "health_dose_logs" USING btree ("mix_id");--> statement-breakpoint
CREATE INDEX "health_history_seat_regimen_seq_idx" ON "health_history" USING btree ("seat","regimen","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "health_items_seat_kind_name_key_idx" ON "health_items" USING btree ("seat","kind","name_key");--> statement-breakpoint
CREATE INDEX "health_mixes_seat_item_idx" ON "health_mixes" USING btree ("seat","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "health_occurrences_unique_slot_idx" ON "health_occurrences" USING btree ("seat","kind","cycle_name","due_on","time");--> statement-breakpoint
CREATE INDEX "health_occurrences_seat_kind_due_idx" ON "health_occurrences" USING btree ("seat","kind","due_on");