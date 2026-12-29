CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"session_key" text NOT NULL,
	"seat" integer NOT NULL,
	"expires" double precision NOT NULL,
	CONSTRAINT "sessions_seat_check" CHECK ("sessions"."seat" in (1, 2))
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_session_key_idx" ON "sessions" USING btree ("session_key");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires");