import { and, eq, sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { ORPCError } from "@orpc/nest";
import pg from "pg";
import { settings, type Settings } from "@house/contract";
import { members } from "./db/schema";
import { databaseUrl } from "./env";

// Fixed login identities are independent of editable display names.
export const household = [
  { seat: 1, username: "sean", name: "Sean Hellebusch" },
  { seat: 2, username: "kelly", name: "Kelly Hellebusch" },
] as const;
type Username = (typeof household)[number]["username"];

export async function connectStore(url = databaseUrl()) {
  return Store.connect(url);
}

export class Store {
  private constructor(
    private pool: pg.Pool,
    private db: NodePgDatabase,
  ) {}

  static async connect(url: string) {
    const pool = new pg.Pool({ connectionString: url });
    return new Store(pool, drizzle(pool));
  }

  async ready() {
    for (const { username } of household) {
      if (!(await this.credentials(username))) return false;
    }
    return true;
  }

  async initialize(hashes: Record<Username, string>) {
    await this.db.transaction(async (tx) => {
      // Keep existing settings and revisions when provisioning former
      // passwordless seats. Never replace a password by re-running setup.
      for (const { seat, username, name } of household) {
        const [row] = await tx
          .select({ password: members.password })
          .from(members)
          .where(eq(members.seat, seat));
        if (row?.password)
          throw new Error("Household passwords already configured.");
        if (row) {
          await tx
            .update(members)
            .set({ password: hashes[username] })
            .where(eq(members.seat, seat));
        } else {
          await tx.insert(members).values({
            seat,
            password: hashes[username],
            data: initialSettings(name),
          });
        }
      }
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
      .where(eq(members.seat, member.seat));
    if (row?.password) return { seat: member.seat, hash: row.password };
  }

  async read(seat: number) {
    const [row] = await this.db
      .select({ data: members.data, revision: members.revision })
      .from(members)
      .where(eq(members.seat, seat));
    if (!row) throw new ORPCError("UNAUTHORIZED");
    return {
      data: settings.parse(row.data),
      revision: row.revision,
    };
  }

  async commit(seat: number, revision: number, data: Settings) {
    const result = await this.db
      .update(members)
      .set({
        data: settings.parse(data),
        revision: sql`${members.revision} + 1`,
      })
      .where(and(eq(members.seat, seat), eq(members.revision, revision)));
    if (!result.rowCount)
      throw new ORPCError("CONFLICT", {
        message: "Your settings changed. Ask again for a fresh preview.",
      });
  }

  async reset() {
    await this.db.delete(members);
  }

  async onModuleDestroy() {
    if (this.pool.ended) return;
    await this.pool.end();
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
