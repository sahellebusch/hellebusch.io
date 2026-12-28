import type { PushSubscriptionEntity } from "../entities/push-subscription.entity";
import type { CheckinPushPayload } from "../types/checkin.types";

export type PushSendResult = "sent" | "gone" | "skipped";

export abstract class PushSenderPort {
  abstract publicKey(): string | null;
  abstract isConfigured(): boolean;
  abstract send(
    subscription: PushSubscriptionEntity,
    payload: CheckinPushPayload,
  ): Promise<PushSendResult>;
}
