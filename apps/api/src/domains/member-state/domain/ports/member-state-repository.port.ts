import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { MemberStateAggregate } from "../aggregates/member-state.aggregate";

export type MemberStateWhereUnique = WhereUnique<{ seat: number }>;
export type FindOneMemberStateOptions = { where: MemberStateWhereUnique };

export abstract class MemberStateRepositoryPort {
  abstract findOne(
    options: FindOneMemberStateOptions,
  ): Promise<MemberStateAggregate | null>;

  abstract save(
    aggregate: MemberStateAggregate,
    expectedRevision: number,
  ): Promise<number>;
}
