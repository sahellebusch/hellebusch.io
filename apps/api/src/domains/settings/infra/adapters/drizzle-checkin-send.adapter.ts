import { Inject, Injectable } from "@nestjs/common";
import { and, eq, type InferSelectModel } from "drizzle-orm";
import { checkinSends } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import type { CheckinSendRecord } from "../../domain/types/checkin.types";
import {
  CheckinSendRepositoryPort,
  type FindOneCheckinSendOptions,
} from "../../domain/ports/checkin-send-repository.port";

type CheckinSendRow = InferSelectModel<typeof checkinSends>;

@Injectable()
export class DrizzleCheckinSendAdapter extends CheckinSendRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOneCheckinSendOptions): Promise<CheckinSendRecord | null> {
    const [record] = await this.database.db
      .select()
      .from(checkinSends)
      .where(
        and(
          eq(checkinSends.seat, where.seatDateSlot.seat),
          eq(checkinSends.localDate, where.seatDateSlot.localDate),
          eq(checkinSends.slot, where.seatDateSlot.slot),
        ),
      )
      .limit(1);
    return record ? this.toDomain(record) : null;
  }

  async save(record: CheckinSendRecord): Promise<boolean> {
    const inserted = await this.database.db
      .insert(checkinSends)
      .values(this.toRecord(record))
      .onConflictDoNothing()
      .returning({ seat: checkinSends.seat });
    return inserted.length === 1;
  }

  private toDomain(record: CheckinSendRow): CheckinSendRecord {
    return {
      seat: record.seat,
      localDate: record.localDate,
      slot: record.slot,
      sentAt: record.sentAt,
    };
  }

  private toRecord(record: CheckinSendRecord) {
    return {
      seat: record.seat,
      localDate: record.localDate,
      slot: record.slot,
      sentAt: record.sentAt,
    };
  }
}
