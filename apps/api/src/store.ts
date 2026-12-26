import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { ORPCError } from "@orpc/nest";
import { settings, type Settings } from "@house/contract";

export function localStore(demo: boolean) {
  mkdirSync(".household", { recursive: true, mode: 0o700 });
  return new Store(
    demo ? ".household/demo.sqlite" : ".household/settings.sqlite",
  );
}

export class Store {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`CREATE TABLE IF NOT EXISTS members (
      seat INTEGER PRIMARY KEY CHECK(seat IN (1,2)),
      email TEXT UNIQUE COLLATE NOCASE,
      password TEXT,
      subject TEXT UNIQUE,
      data TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0
    ) STRICT`);
  }

  bindSubject(seat: number, subject: string) {
    this.db
      .prepare(
        "INSERT OR IGNORE INTO members(seat,subject,data) VALUES (?,?,?)",
      )
      .run(
        seat,
        subject,
        JSON.stringify(initialSettings(seat === 1 ? "Sean" : "Kelly")),
      );
    if (
      !this.db
        .prepare("SELECT seat FROM members WHERE seat=? AND subject=?")
        .get(seat, subject)
    )
      throw new ORPCError("UNAUTHORIZED");
  }

  initialize(members: [Account, Account]) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      members.forEach(({ email, hash, data }, index) => {
        this.db
          .prepare(
            "INSERT INTO members(seat,email,password,data) VALUES(?,?,?,?)",
          )
          .run(index + 1, email, hash, JSON.stringify(settings.parse(data)));
      });
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  credentials(email: string) {
    const row = this.db
      .prepare("SELECT seat,password FROM members WHERE email=?")
      .get(email);
    if (row) return { seat: Number(row.seat), hash: String(row.password) };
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
type Account = { email: string; hash: string; data: Settings };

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
  };
}
