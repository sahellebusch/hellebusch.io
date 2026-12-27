import { sql } from "drizzle-orm";
import { check, integer, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import type { Settings } from "@house/contract";

export const members = pgTable(
  "members",
  {
    seat: integer("seat").primaryKey(),
    password: text("password").notNull(),
    data: jsonb("data").$type<Settings>().notNull(),
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    check("members_seat_check", sql`${table.seat} in (1, 2)`),
    check("members_revision_check", sql`${table.revision} >= 0`),
  ],
);
