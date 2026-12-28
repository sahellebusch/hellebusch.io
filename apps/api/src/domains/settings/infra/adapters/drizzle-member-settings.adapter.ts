import { Inject, Injectable } from "@nestjs/common";
import { and, eq, sql, type InferSelectModel } from "drizzle-orm";
import { members, memberSettings } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { defaultSettingsForSeat } from "../../../identity/domain/contracts/household-roster";
import { MemberSettingsAggregate } from "../../domain/aggregates/member-settings.aggregate";
import { StaleSettingsRevisionError } from "../../domain/errors/settings.error";
import {
  type FindOneMemberSettingsOptions,
  MemberSettingsRepositoryPort,
} from "../../domain/ports/member-settings-repository.port";

type SettingsRow = InferSelectModel<typeof memberSettings>;

@Injectable()
export class DrizzleMemberSettingsAdapter extends MemberSettingsRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOneMemberSettingsOptions): Promise<MemberSettingsAggregate | null> {
    const [record] = await this.database.db
      .select()
      .from(memberSettings)
      .where(eq(memberSettings.seat, where.seat))
      .limit(1);
    if (record) {
      return this.toDomain(record);
    }
    const [member] = await this.database.db
      .select({ seat: members.seat })
      .from(members)
      .where(eq(members.seat, where.seat))
      .limit(1);
    if (!member) {
      return null;
    }
    return MemberSettingsAggregate.create({
      seat: where.seat,
      revision: 0,
      data: defaultSettingsForSeat(where.seat),
    });
  }

  async save(
    aggregate: MemberSettingsAggregate,
    expectedRevision: number,
  ): Promise<number> {
    const record = this.toRecord(aggregate);
    if (expectedRevision === 0) {
      const inserted = await this.database.db
        .insert(memberSettings)
        .values({
          ...record,
          revision: 1,
        })
        .onConflictDoUpdate({
          target: memberSettings.seat,
          set: {
            displayName: record.displayName,
            timeZone: record.timeZone,
            clock: record.clock,
            doseDue: record.doseDue,
            doseMissed: record.doseMissed,
            cycleEnding: record.cycleEnding,
            cycleOff: record.cycleOff,
            revision: sql`${memberSettings.revision} + 1`,
          },
          setWhere: eq(memberSettings.revision, 0),
        })
        .returning({ revision: memberSettings.revision });

      if (inserted.length !== 1) {
        throw new StaleSettingsRevisionError();
      }
      return inserted[0].revision;
    }

    const updated = await this.database.db
      .update(memberSettings)
      .set({
        displayName: record.displayName,
        timeZone: record.timeZone,
        clock: record.clock,
        doseDue: record.doseDue,
        doseMissed: record.doseMissed,
        cycleEnding: record.cycleEnding,
        cycleOff: record.cycleOff,
        revision: sql`${memberSettings.revision} + 1`,
      })
      .where(
        and(
          eq(memberSettings.seat, record.seat),
          eq(memberSettings.revision, expectedRevision),
        ),
      )
      .returning({ revision: memberSettings.revision });

    if (updated.length !== 1) {
      throw new StaleSettingsRevisionError();
    }
    return updated[0].revision;
  }

  private toDomain(record: SettingsRow): MemberSettingsAggregate {
    return MemberSettingsAggregate.create({
      seat: record.seat,
      revision: record.revision,
      data: {
        preferences: {
          displayName: record.displayName,
          timeZone: record.timeZone,
          clock: record.clock,
        },
        reminders: {
          doseDue: record.doseDue,
          doseMissed: record.doseMissed,
          cycleEnding: record.cycleEnding,
          cycleOff: record.cycleOff,
        },
      },
    });
  }

  private toRecord(aggregate: MemberSettingsAggregate) {
    const { preferences, reminders } = aggregate.data;
    return {
      seat: aggregate.seat,
      displayName: preferences.displayName,
      timeZone: preferences.timeZone,
      clock: preferences.clock,
      doseDue: reminders.doseDue,
      doseMissed: reminders.doseMissed,
      cycleEnding: reminders.cycleEnding,
      cycleOff: reminders.cycleOff,
    };
  }
}
