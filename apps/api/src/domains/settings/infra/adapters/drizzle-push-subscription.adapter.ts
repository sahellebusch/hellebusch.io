import { Inject, Injectable } from "@nestjs/common";
import { and, eq, type InferSelectModel } from "drizzle-orm";
import { pushSubscriptions } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { PushSubscriptionEntity } from "../../domain/entities/push-subscription.entity";
import { SettingsRuleViolationError } from "../../domain/errors/settings.error";
import {
  type DeletePushSubscriptionOptions,
  type FindManyPushSubscriptionsOptions,
  type FindOnePushSubscriptionOptions,
  PushSubscriptionRepositoryPort,
} from "../../domain/ports/push-subscription-repository.port";

type PushSubscriptionRow = InferSelectModel<typeof pushSubscriptions>;

@Injectable()
export class DrizzlePushSubscriptionAdapter extends PushSubscriptionRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findOne({
    where,
  }: FindOnePushSubscriptionOptions): Promise<PushSubscriptionEntity | null> {
    const [record] = await this.database.db
      .select()
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.seat, where.seatEndpoint.seat),
          eq(pushSubscriptions.endpoint, where.seatEndpoint.endpoint),
        ),
      )
      .limit(1);
    return record ? this.toDomain(record) : null;
  }

  async findMany(
    options?: FindManyPushSubscriptionsOptions,
  ): Promise<PushSubscriptionEntity[]> {
    const rows = options?.where?.seat
      ? await this.database.db
          .select()
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.seat, options.where.seat))
      : await this.database.db.select().from(pushSubscriptions);
    return rows.map((row) => this.toDomain(row));
  }

  async save(entity: PushSubscriptionEntity): Promise<void> {
    const record = this.toRecord(entity);
    const saved = await this.database.db
      .insert(pushSubscriptions)
      .values(record)
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          p256dh: record.p256dh,
          auth: record.auth,
        },
        setWhere: eq(pushSubscriptions.seat, record.seat),
      })
      .returning({ id: pushSubscriptions.id });
    if (!saved.length)
      throw new SettingsRuleViolationError(
        "This browser is already subscribed. Disable notifications in the original account first.",
      );
  }

  async delete({ where }: DeletePushSubscriptionOptions): Promise<void> {
    await this.database.db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.seat, where.seatEndpoint.seat),
          eq(pushSubscriptions.endpoint, where.seatEndpoint.endpoint),
        ),
      );
  }

  private toDomain(record: PushSubscriptionRow): PushSubscriptionEntity {
    return PushSubscriptionEntity.create({
      id: record.id,
      seat: record.seat,
      endpoint: record.endpoint,
      p256dh: record.p256dh,
      auth: record.auth,
      createdAt: record.createdAt,
    });
  }

  private toRecord(entity: PushSubscriptionEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      endpoint: entity.endpoint,
      p256dh: entity.p256dh,
      auth: entity.auth,
      createdAt: entity.createdAt,
    };
  }
}
