import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { Session } from "../entities/session.entity";

export type SessionWhereUnique = WhereUnique<{ token: string }>;
export type FindOneSessionOptions = { where: SessionWhereUnique };

export abstract class SessionStorePort {
  abstract findOne(options: FindOneSessionOptions): Promise<Session | null>;
  abstract save(token: string, session: Session): Promise<void>;
  abstract delete(options: FindOneSessionOptions): Promise<void>;
  abstract deleteExpired(now: number): Promise<void>;
}
