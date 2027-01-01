CREATE TABLE "kitchen_recipes" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"name_key" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"servings" integer,
	"prep_minutes" integer,
	"cook_minutes" integer,
	"ingredients" jsonb NOT NULL,
	"steps" jsonb NOT NULL,
	"tags" jsonb NOT NULL,
	"source_url" text,
	"source_title" text,
	"notes" text DEFAULT '' NOT NULL,
	"search_text" text DEFAULT '' NOT NULL,
	"created_by_seat" integer NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "kitchen_recipes_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "kitchen_recipes_created_by_seat_check" CHECK ("kitchen_recipes"."created_by_seat" in (1, 2)),
	CONSTRAINT "kitchen_recipes_revision_check" CHECK ("kitchen_recipes"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "chat_turns" ADD COLUMN "recipes" jsonb;--> statement-breakpoint
ALTER TABLE "kitchen_recipes" ADD CONSTRAINT "kitchen_recipes_created_by_seat_members_seat_fk" FOREIGN KEY ("created_by_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_recipes_name_key_idx" ON "kitchen_recipes" USING btree ("name_key");--> statement-breakpoint
CREATE INDEX "kitchen_recipes_seq_idx" ON "kitchen_recipes" USING btree ("seq");--> statement-breakpoint
ALTER TABLE "kitchen_recipes" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce("title", '') || ' ' || coalesce("summary", '') || ' ' || coalesce("search_text", '') || ' ' || coalesce("notes", ''))) STORED;--> statement-breakpoint
CREATE INDEX "kitchen_recipes_search_idx" ON "kitchen_recipes" USING gin ("search_vector");