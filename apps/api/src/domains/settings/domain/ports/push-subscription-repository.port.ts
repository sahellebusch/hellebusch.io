import type {
  DeleteOptions,
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { PushSubscriptionEntity } from "../entities/push-subscription.entity";

export type PushSubscriptionWhereUnique = WhereUnique<{
  seatEndpoint: {
    seat: number;
    endpoint: string;
  };
}>;

export type PushSubscriptionWhere = Where<{
  seat: number;
}>;

export type FindOnePushSubscriptionOptions = {
  where: PushSubscriptionWhereUnique;
};

export type FindManyPushSubscriptionsOptions = {
  where?: PushSubscriptionWhere;
};

export type DeletePushSubscriptionOptions =
  DeleteOptions<PushSubscriptionWhereUnique>;

export abstract class PushSubscriptionRepositoryPort {
  abstract findOne(
    options: FindOnePushSubscriptionOptions,
  ): Promise<PushSubscriptionEntity | null>;
  abstract findMany(
    options?: FindManyPushSubscriptionsOptions,
  ): Promise<PushSubscriptionEntity[]>;
  abstract save(entity: PushSubscriptionEntity): Promise<void>;
  abstract delete(options: DeletePushSubscriptionOptions): Promise<void>;
}
