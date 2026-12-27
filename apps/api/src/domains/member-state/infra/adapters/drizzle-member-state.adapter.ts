import { Inject, Injectable } from "@nestjs/common";
import { and, eq, sql, type InferSelectModel } from "drizzle-orm";
import { members } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { MemberStateAggregate } from "../../domain/aggregates/member-state.aggregate";
import { StaleMemberRevisionError } from "../../domain/errors/member-state.error";
import {
  type FindOneMemberStateOptions,
  MemberStateRepositoryPort,
} from "../../domain/ports/member-state-repository.port";

type MemberStateRecord = Pick<
  InferSelectModel<typeof members>,
  "seat" | "data" | "revision"
>;

@Injectable()
export class DrizzleMemberStateAdapter extends MemberStateRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOneMemberStateOptions): Promise<MemberStateAggregate | null> {
    const [record] = await this.database.db
      .select({
        seat: members.seat,
        data: members.data,
        revision: members.revision,
      })
      .from(members)
      .where(eq(members.seat, where.seat))
      .limit(1);
    return record ? this.toDomain(record) : null;
  }

  async save(
    aggregate: MemberStateAggregate,
    expectedRevision: number,
  ): Promise<number> {
    const record = this.toRecord(aggregate);
    const updated = await this.database.db
      .update(members)
      .set({
        data: record.data,
        revision: sql`${members.revision} + 1`,
      })
      .where(
        and(
          eq(members.seat, record.seat),
          eq(members.revision, expectedRevision),
        ),
      )
      .returning({ revision: members.revision });

    if (updated.length !== 1) {
      throw new StaleMemberRevisionError();
    }
    return updated[0].revision;
  }

  private toDomain(record: MemberStateRecord): MemberStateAggregate {
    return MemberStateAggregate.create({
      seat: record.seat,
      revision: record.revision,
      data: record.data,
    });
  }

  private toRecord(aggregate: MemberStateAggregate) {
    return {
      seat: aggregate.seat,
      data: aggregate.data,
    };
  }
}
