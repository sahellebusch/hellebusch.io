import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { ORPCError } from "@orpc/nest";
import { and, eq, sql } from "drizzle-orm";
import type pg from "pg";
import { settings, type Settings } from "@house/contract";
import { createDatabase, createPool, DatabaseConnection } from "./db/index";
import { members } from "./db/schema";
import {
  household,
  initialSettings,
  type Username,
} from "./domains/identity/domain/contracts/household-roster";
import {
  HouseholdAlreadyConfiguredError,
  PartialHouseholdStateError,
} from "./domains/identity/domain/errors/identity.error";
import { createHouseholdSetupService } from "./domains/identity/identity.module";

export {
  household,
  HouseholdAlreadyConfiguredError,
  initialSettings,
  PartialHouseholdStateError,
  type Username,
};

export function createStore(pool: pg.Pool = createPool()) {
  return new Store(pool);
}

@Injectable()
export class Store implements OnModuleDestroy {
  readonly connection: DatabaseConnection;

  constructor(poolOrConnection: pg.Pool | DatabaseConnection = createPool()) {
    this.connection =
      poolOrConnection instanceof DatabaseConnection
        ? poolOrConnection
        : createDatabase(poolOrConnection);
  }

  checkDatabase() {
    return this.connection.checkDatabase();
  }

  ready() {
    return createHouseholdSetupService(this.connection).isReady();
  }

  initialize(hashes: Record<Username, string>) {
    return createHouseholdSetupService(this.connection).provisionSeats(hashes);
  }

  async read(seat: number) {
    const [row] = await this.connection.db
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
    const updated = await this.connection.db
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
    return this.connection.close();
  }

  onModuleDestroy() {
    return this.close();
  }
}
