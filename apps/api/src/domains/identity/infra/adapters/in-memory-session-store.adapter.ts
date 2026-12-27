import { Injectable } from "@nestjs/common";
import type { Session } from "../../domain/entities/session.entity";
import {
  type FindOneSessionOptions,
  SessionStorePort,
} from "../../domain/ports/session-store.port";

@Injectable()
export class InMemorySessionStoreAdapter extends SessionStorePort {
  private readonly sessions = new Map<string, Session>();

  findOne({ where }: FindOneSessionOptions): Session | null {
    return this.sessions.get(where.token) ?? null;
  }

  save(token: string, session: Session): void {
    this.sessions.set(token, session);
  }

  delete({ where }: FindOneSessionOptions): void {
    this.sessions.delete(where.token);
  }

  deleteExpired(now: number): void {
    for (const [token, session] of this.sessions) {
      if (session.expires <= now) {
        this.sessions.delete(token);
      }
    }
  }
}
