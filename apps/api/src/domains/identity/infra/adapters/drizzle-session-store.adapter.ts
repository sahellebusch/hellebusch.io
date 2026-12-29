import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  eq,
  gt,
  gte,
  lt,
  lte,
  type InferSelectModel,
  type SQL,
} from "drizzle-orm";
import { sessions } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import type { Comparison } from "../../../../shared/ddd/repository-query.types";
import type { Session } from "../../domain/entities/session.entity";
import {
  type DeleteSessionOptions,
  type FindOneSessionOptions,
  SessionStorePort,
} from "../../domain/ports/session-store.port";

type SessionRow = InferSelectModel<typeof sessions>;

@Injectable()
export class DrizzleSessionStoreAdapter extends SessionStorePort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({ where }: FindOneSessionOptions): Promise<Session | null> {
    const [record] = await this.database.db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, hashToken(where.token)))
      .limit(1);
    return record ? this.toDomain(record) : null;
  }

  async save(token: string, session: Session): Promise<void> {
    await this.database.db
      .insert(sessions)
      .values(this.toRecord(token, session));
  }

  async delete({ where }: DeleteSessionOptions): Promise<void> {
    const conditions: SQL[] = [];
    if (where.token !== undefined) {
      conditions.push(eq(sessions.tokenHash, hashToken(where.token)));
    }
    if (where.expires !== undefined) {
      conditions.push(...expiresConditions(where.expires));
    }
    if (conditions.length === 0) return;
    await this.database.db.delete(sessions).where(and(...conditions));
  }

  private toDomain(record: SessionRow): Session {
    return {
      key: record.sessionKey,
      seat: record.seat,
      expires: record.expires,
    };
  }

  private toRecord(token: string, session: Session) {
    return {
      tokenHash: hashToken(token),
      sessionKey: session.key,
      seat: session.seat,
      expires: session.expires,
    };
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function expiresConditions(expires: number | Comparison<number>): SQL[] {
  if (typeof expires === "number") {
    return [eq(sessions.expires, expires)];
  }
  const conditions: SQL[] = [];
  if (expires.eq !== undefined) {
    conditions.push(eq(sessions.expires, expires.eq));
  }
  if (expires.lte !== undefined) {
    conditions.push(lte(sessions.expires, expires.lte));
  }
  if (expires.lt !== undefined) {
    conditions.push(lt(sessions.expires, expires.lt));
  }
  if (expires.gte !== undefined) {
    conditions.push(gte(sessions.expires, expires.gte));
  }
  if (expires.gt !== undefined) {
    conditions.push(gt(sessions.expires, expires.gt));
  }
  return conditions;
}
