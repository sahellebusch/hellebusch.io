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
	"photo_media_type" text,
	"photo_data" text,
	"search_text" text DEFAULT '' NOT NULL,
	"created_by_seat" integer NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "kitchen_recipes_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "kitchen_recipes_created_by_seat_check" CHECK ("kitchen_recipes"."created_by_seat" in (1, 2)),
	CONSTRAINT "kitchen_recipes_revision_check" CHECK ("kitchen_recipes"."revision" >= 0),
	CONSTRAINT "kitchen_recipes_photo_check" CHECK ((
        ("kitchen_recipes"."photo_media_type" is null and "kitchen_recipes"."photo_data" is null)
        or (
          "kitchen_recipes"."photo_media_type" in ('image/jpeg', 'image/png', 'image/webp')
          and "kitchen_recipes"."photo_data" is not null
        )
      ))
);
--> statement-breakpoint
ALTER TABLE "chat_turns" ADD COLUMN "images" jsonb;--> statement-breakpoint
ALTER TABLE "chat_turns" ADD COLUMN "recipes" jsonb;--> statement-breakpoint
ALTER TABLE "kitchen_recipes" ADD CONSTRAINT "kitchen_recipes_created_by_seat_members_seat_fk" FOREIGN KEY ("created_by_seat") REFERENCES "public"."members"("seat") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_recipes_name_key_idx" ON "kitchen_recipes" USING btree ("name_key");--> statement-breakpoint
CREATE INDEX "kitchen_recipes_seq_idx" ON "kitchen_recipes" USING btree ("seq");