CREATE TABLE "chore_completions" (
	"id" text PRIMARY KEY NOT NULL,
	"chore_id" text NOT NULL,
	"completed_on" text NOT NULL,
	"completed_by_seat" integer NOT NULL,
	"previous_next_due_on" text NOT NULL,
	"completed_at" text NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "chore_completions_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "chore_completions_completed_by_seat_check" CHECK ("chore_completions"."completed_by_seat" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "chores" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"interval_count" integer NOT NULL,
	"interval_unit" text NOT NULL,
	"first_due_on" text NOT NULL,
	"next_due_on" text NOT NULL,
	"owner_seat" integer,
	"created_by_seat" integer NOT NULL,
	"archived_at" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "chores_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "chores_interval_count_check" CHECK ("chores"."interval_count" >= 1),
	CONSTRAINT "chores_interval_unit_check" CHECK ("chores"."interval_unit" in ('days', 'weeks', 'months')),
	CONSTRAINT "chores_owner_seat_check" CHECK ("chores"."owner_seat" is null or "chores"."owner_seat" in (1, 2)),
	CONSTRAINT "chores_created_by_seat_check" CHECK ("chores"."created_by_seat" in (1, 2)),
	CONSTRAINT "chores_revision_check" CHECK ("chores"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "todos" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"due_on" text,
	"owner_seat" integer,
	"created_by_seat" integer NOT NULL,
	"completed_at" text,
	"completed_by_seat" integer,
	"archived_at" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "todos_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "todos_owner_seat_check" CHECK ("todos"."owner_seat" is null or "todos"."owner_seat" in (1, 2)),
	CONSTRAINT "todos_created_by_seat_check" CHECK ("todos"."created_by_seat" in (1, 2)),
	CONSTRAINT "todos_completed_by_seat_check" CHECK ("todos"."completed_by_seat" is null or "todos"."completed_by_seat" in (1, 2)),
	CONSTRAINT "todos_revision_check" CHECK ("todos"."revision" >= 0),
	CONSTRAINT "todos_completed_check" CHECK ((
        ("todos"."completed_at" is null and "todos"."completed_by_seat" is null)
        or (
          "todos"."completed_at" is not null
          and "todos"."completed_by_seat" is not null
        )
      ))
);
--> statement-breakpoint
ALTER TABLE "chore_completions" ADD CONSTRAINT "chore_completions_chore_id_chores_id_fk" FOREIGN KEY ("chore_id") REFERENCES "public"."chores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_completions" ADD CONSTRAINT "chore_completions_completed_by_seat_members_seat_fk" FOREIGN KEY ("completed_by_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chores" ADD CONSTRAINT "chores_owner_seat_members_seat_fk" FOREIGN KEY ("owner_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chores" ADD CONSTRAINT "chores_created_by_seat_members_seat_fk" FOREIGN KEY ("created_by_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_owner_seat_members_seat_fk" FOREIGN KEY ("owner_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_created_by_seat_members_seat_fk" FOREIGN KEY ("created_by_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_completed_by_seat_members_seat_fk" FOREIGN KEY ("completed_by_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chore_completions_chore_seq_idx" ON "chore_completions" USING btree ("chore_id","seq");--> statement-breakpoint
CREATE INDEX "chores_next_due_idx" ON "chores" USING btree ("next_due_on");--> statement-breakpoint
CREATE INDEX "chores_archived_idx" ON "chores" USING btree ("archived_at");--> statement-breakpoint
CREATE INDEX "todos_archived_completed_idx" ON "todos" USING btree ("archived_at","completed_at");