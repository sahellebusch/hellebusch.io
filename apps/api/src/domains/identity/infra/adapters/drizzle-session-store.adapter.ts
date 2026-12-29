import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { eq, lte, type InferSelectModel } from "drizzle-orm";
import { sessions } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import type { Session } from "../../domain/entities/session.entity";
import {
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

  async delete({ where }: FindOneSessionOptions): Promise<void> {
    await this.database.db
      .delete(sessions)
      .where(eq(sessions.tokenHash, hashToken(where.token)));
  }

  async deleteExpired(now: number): Promise<void> {
    await this.database.db.delete(sessions).where(lte(sessions.expires, now));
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
