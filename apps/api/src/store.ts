import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { ORPCError } from "@orpc/nest";
import { and, asc, eq, sql } from "drizzle-orm";
import type pg from "pg";
import { settings, type Settings } from "@house/contract";
import { createDb, createPool } from "./db/index";
import { members } from "./db/schema";

// Fixed login identities are independent of editable display names.
export const household = [
  { seat: 1, username: "sean", name: "Sean Hellebusch" },
  { seat: 2, username: "kelly", name: "Kelly Hellebusch" },
] as const;
export type Username = (typeof household)[number]["username"];

const SETUP_ADVISORY_LOCK = 7_812_001;

export class HouseholdAlreadyConfiguredError extends Error {
  constructor() {
    super("Household passwords already configured.");
    this.name = "HouseholdAlreadyConfiguredError";
  }
}

export class PartialHouseholdStateError extends Error {
  constructor(count: number) {
    super(
      `Household database is partially provisioned (${count} of ${household.length} seats present).`,
    );
    this.name = "PartialHouseholdStateError";
  }
}

export function createStore(pool: pg.Pool = createPool()) {
  return new Store(pool);
}

@Injectable()
export class Store implements OnModuleDestroy {
  private db: ReturnType<typeof createDb>;
  private closing?: Promise<void>;

  constructor(private pool: pg.Pool = createPool()) {
    this.db = createDb(pool);
  }

  async checkDatabase() {
    await this.db.select({ seat: members.seat }).from(members).limit(1);
  }

  async ready() {
    const rows = await this.db
      .select({ seat: members.seat })
      .from(members)
      .orderBy(asc(members.seat));
    if (rows.length === 0) return false;
    if (rows.length === household.length) return true;
    throw new PartialHouseholdStateError(rows.length);
  }

  async initialize(hashes: Record<Username, string>) {
    await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(${SETUP_ADVISORY_LOCK})`,
      );
      const existing = await tx
        .select({ seat: members.seat })
        .from(members)
        .orderBy(asc(members.seat));
      if (existing.length === household.length) {
        throw new HouseholdAlreadyConfiguredError();
      }
      if (existing.length > 0) {
        throw new PartialHouseholdStateError(existing.length);
      }
      await tx.insert(members).values(
        household.map(({ seat, username, name }) => ({
          seat,
          password: hashes[username],
          data: initialSettings(name),
          revision: 0,
        })),
      );
    });
  }

  async credentials(username: string) {
    const member = household.find(
      (m) => m.username === username.trim().toLowerCase(),
    );
    if (!member) return;
    const [row] = await this.db
      .select({ password: members.password })
      .from(members)
      .where(eq(members.seat, member.seat))
      .limit(1);
    if (row?.password) return { seat: member.seat, hash: row.password };
  }

  async read(seat: number) {
    const [row] = await this.db
      .select({ data: members.data, revision: members.revision })
      .from(members)
      .where(eq(members.seat, seat))
      .limit(1);
    if (!row) throw new ORPCError("UNAUTHORIZED");
    return {
      data: settings.parse(structuredClone(row.data)),
      revision: row.revision,
    };
  }

  async commit(seat: number, revision: number, data: Settings) {
    const validated = settings.parse(data);
    const updated = await this.db
      .update(members)
      .set({
        data: validated,
        revision: sql`${members.revision} + 1`,
      })
      .where(and(eq(members.seat, seat), eq(members.revision, revision)))
      .returning({ revision: members.revision });
    if (updated.length !== 1) {
      throw new ORPCError("CONFLICT", {
        message: "Your settings changed. Ask again for a fresh preview.",
      });
    }
    return updated[0].revision;
  }

  close() {
    if (!this.closing) {
      this.closing = this.pool.ended ? Promise.resolve() : this.pool.end();
    }
    return this.closing;
  }

  onModuleDestroy() {
    return this.close();
  }
}

export function initialSettings(displayName: string): Settings {
  return {
    preferences: { displayName, timeZone: "America/Boise", clock: "12h" },
    reminders: {
      doseDue: true,
      doseMissed: false,
      cycleEnding: true,
      cycleOff: true,
    },
    cycles: [],
    items: [],
    mixes: [],
    logs: [],
    occurrences: [],
    history: [],
  };
}
