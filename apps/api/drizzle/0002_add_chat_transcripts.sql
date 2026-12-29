CREATE TABLE "chat_conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"seat" integer NOT NULL,
	"title" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "chat_conversations_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "chat_conversations_seat_check" CHECK ("chat_conversations"."seat" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "chat_turns" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"seat" integer NOT NULL,
	"question" text NOT NULL,
	"text" text NOT NULL,
	"preview" jsonb,
	"settings" jsonb,
	"sources" jsonb,
	"activity" jsonb,
	"outcome" text,
	"created_at" text NOT NULL,
	"seq" integer GENERATED ALWAYS AS IDENTITY (sequence name "chat_turns_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	CONSTRAINT "chat_turns_seat_check" CHECK ("chat_turns"."seat" in (1, 2))
);
--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_turns" ADD CONSTRAINT "chat_turns_conversation_id_chat_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_turns" ADD CONSTRAINT "chat_turns_seat_members_seat_fk" FOREIGN KEY ("seat") REFERENCES "public"."members"("seat") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_conversations_seat_seq_idx" ON "chat_conversations" USING btree ("seat","seq");--> statement-breakpoint
CREATE INDEX "chat_turns_conversation_seq_idx" ON "chat_turns" USING btree ("conversation_id","seq");--> statement-breakpoint
CREATE INDEX "chat_turns_seat_preview_idx" ON "chat_turns" USING btree ("seat");