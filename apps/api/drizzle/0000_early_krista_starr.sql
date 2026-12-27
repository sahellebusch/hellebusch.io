CREATE TABLE "members" (
	"seat" integer PRIMARY KEY NOT NULL,
	"password" text NOT NULL,
	"data" jsonb NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "members_seat_check" CHECK ("members"."seat" in (1, 2)),
	CONSTRAINT "members_revision_check" CHECK ("members"."revision" >= 0)
);
