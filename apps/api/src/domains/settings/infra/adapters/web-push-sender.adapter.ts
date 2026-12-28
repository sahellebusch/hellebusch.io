import { Injectable } from "@nestjs/common";
import { sendNotification, setVapidDetails } from "web-push";
import type { PushSubscriptionEntity } from "../../domain/entities/push-subscription.entity";
import { PushDeliveryError } from "../../domain/errors/settings.error";
import {
  PushSenderPort,
  type PushSendResult,
} from "../../domain/ports/push-sender.port";
import type { CheckinPushPayload } from "../../domain/types/checkin.types";

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

export function vapidPrivateKey(): string | null {
  return process.env.VAPID_PRIVATE_KEY?.trim() || null;
}

export function vapidSubject(): string {
  return process.env.VAPID_SUBJECT?.trim() || "mailto:household@localhost";
}

export function hasVapidKeys(): boolean {
  return Boolean(vapidPublicKey() && vapidPrivateKey());
}

@Injectable()
export class WebPushSenderAdapter extends PushSenderPort {
  constructor() {
    super();
    if (hasVapidKeys()) {
      setVapidDetails(vapidSubject(), vapidPublicKey()!, vapidPrivateKey()!);
    }
  }

  publicKey(): string | null {
    return vapidPublicKey();
  }

  isConfigured(): boolean {
    return hasVapidKeys();
  }

  async send(
    subscription: PushSubscriptionEntity,
    payload: CheckinPushPayload,
  ): Promise<PushSendResult> {
    if (!this.isConfigured()) return "skipped";
    try {
      await sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        JSON.stringify(payload),
      );
      return "sent";
    } catch (error) {
      const status =
        error && typeof error === "object" && "statusCode" in error
          ? Number(error.statusCode)
          : 0;
      if (status === 404 || status === 410) return "gone";
      throw new PushDeliveryError(error);
    }
  }
}
