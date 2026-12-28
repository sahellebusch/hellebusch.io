CREATE TABLE "checkin_sends" (
	"seat" integer NOT NULL,
	"local_date" text NOT NULL,
	"slot" text NOT NULL,
	"sent_at" text NOT NULL,
	CONSTRAINT "checkin_sends_seat_check" CHECK ("checkin_sends"."seat" in (1, 2)),
	CONSTRAINT "checkin_sends_slot_check" CHECK ("checkin_sends"."slot" in ('morning', 'evening'))
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "push_subscriptions_seat_check" CHECK ("push_subscriptions"."seat" in (1, 2))
);
--> statement-breakpoint
ALTER TABLE "checkin_sends" ADD CONSTRAINT "checkin_sends_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "checkin_sends_seat_date_slot_idx" ON "checkin_sends" USING btree ("seat","local_date","slot");--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscriptions_endpoint_idx" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_subscriptions_seat_idx" ON "push_subscriptions" USING btree ("seat");--> statement-breakpoint
ALTER TABLE "member_settings" DROP COLUMN "dose_due";--> statement-breakpoint
ALTER TABLE "member_settings" DROP COLUMN "dose_missed";--> statement-breakpoint
ALTER TABLE "member_settings" DROP COLUMN "cycle_ending";--> statement-breakpoint
ALTER TABLE "member_settings" DROP COLUMN "cycle_off";