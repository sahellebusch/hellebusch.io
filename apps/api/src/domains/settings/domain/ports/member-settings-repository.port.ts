import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { MemberSettingsAggregate } from "../aggregates/member-settings.aggregate";

export type MemberSettingsWhereUnique = WhereUnique<{
  seat: number;
}>;

export type FindOneMemberSettingsOptions = {
  where: MemberSettingsWhereUnique;
};

export abstract class MemberSettingsRepositoryPort {
  abstract findOne(
    options: FindOneMemberSettingsOptions,
  ): Promise<MemberSettingsAggregate | null>;
  abstract save(
    aggregate: MemberSettingsAggregate,
    expectedRevision: number,
  ): Promise<number>;
}
