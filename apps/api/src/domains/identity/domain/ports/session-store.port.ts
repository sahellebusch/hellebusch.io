import type {
  Comparison,
  DeleteOptions,
  NonEmptyWhere,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { Session } from "../entities/session.entity";

export type SessionWhereUnique = WhereUnique<{ token: string }>;
export type SessionWhere = NonEmptyWhere<{
  token: string;
  expires: number | Comparison<number>;
}>;

export type FindOneSessionOptions = { where: SessionWhereUnique };
export type DeleteSessionOptions = DeleteOptions<SessionWhere>;

export abstract class SessionStorePort {
  abstract findOne(options: FindOneSessionOptions): Promise<Session | null>;
  abstract save(token: string, session: Session): Promise<void>;
  abstract delete(options: DeleteSessionOptions): Promise<void>;
}
