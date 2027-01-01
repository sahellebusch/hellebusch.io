ALTER TABLE "kitchen_recipes" ADD COLUMN "photo_media_type" text;--> statement-breakpoint
ALTER TABLE "kitchen_recipes" ADD COLUMN "photo_data" text;--> statement-breakpoint
ALTER TABLE "kitchen_recipes" ADD CONSTRAINT "kitchen_recipes_photo_check" CHECK ((
        ("kitchen_recipes"."photo_media_type" is null and "kitchen_recipes"."photo_data" is null)
        or (
          "kitchen_recipes"."photo_media_type" in ('image/jpeg', 'image/png', 'image/webp')
          and "kitchen_recipes"."photo_data" is not null
        )
      ));