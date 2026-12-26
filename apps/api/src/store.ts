import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { ORPCError } from "@orpc/nest";
import { settings, type Settings } from "@house/contract";

// Fixed login identities are independent of editable display names.
export const household = [
  { seat: 1, username: "sean", name: "Sean Hellebusch" },
  { seat: 2, username: "kelly", name: "Kelly Hellebusch" },
] as const;
type Username = (typeof household)[number]["username"];

export function localStore() {
  mkdirSync(".household", { recursive: true, mode: 0o700 });
  return new Store(".household/settings.sqlite");
}

export function hostedStore() {
  const dir =
    process.env.DATA_DIR ||
    process.env.RAILWAY_VOLUME_MOUNT_PATH ||
    ".household";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, "settings.sqlite");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  return new Store(path);
}

export class Store {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`CREATE TABLE IF NOT EXISTS members (
      seat INTEGER PRIMARY KEY CHECK(seat IN (1,2)),
      password TEXT NOT NULL,
      data TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0
    ) STRICT`);
  }

  get ready() {
    return household.every(({ username }) => this.credentials(username));
  }

  initialize(hashes: Record<Username, string>) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      // Keep existing settings and revisions when provisioning former
      // passwordless seats. Never replace a password by re-running setup.
      const provision = this.db.prepare(`
        INSERT INTO members(seat,password,data) VALUES(?,?,?)
        ON CONFLICT(seat) DO UPDATE SET password=excluded.password
        WHERE members.password IS NULL`);
      for (const { seat, username, name } of household) {
        const result = provision.run(
          seat,
          hashes[username],
          JSON.stringify(initialSettings(name)),
        );
        if (!result.changes)
          throw new Error("Household passwords already configured.");
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  credentials(username: string) {
    const member = household.find(
      (m) => m.username === username.trim().toLowerCase(),
    );
    if (!member) return;
    const row = this.db
      .prepare("SELECT password FROM members WHERE seat=?")
      .get(member.seat);
    if (row?.password) return { seat: member.seat, hash: String(row.password) };
  }
  read(seat: number) {
    const row = this.db
      .prepare("SELECT data,revision FROM members WHERE seat=?")
      .get(seat);
    if (!row) throw new ORPCError("UNAUTHORIZED");
    return {
      data: settings.parse(JSON.parse(String(row.data))),
      revision: Number(row.revision),
    };
  }
  commit(seat: number, revision: number, data: Settings) {
    const result = this.db
      .prepare(
        "UPDATE members SET data=?, revision=revision+1 WHERE seat=? AND revision=?",
      )
      .run(JSON.stringify(settings.parse(data)), seat, revision);
    if (!result.changes)
      throw new ORPCError("CONFLICT", {
        message: "Your settings changed. Ask again for a fresh preview.",
      });
  }
  onModuleDestroy() {
    this.db.close();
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
