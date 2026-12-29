import { Inject, Injectable } from "@nestjs/common";
import type { PushSubscriptionInput } from "@house/contract";
import { createUlid } from "../../../../shared/ddd/ulid";
import { household } from "../../../identity/domain/contracts/household-roster";
import { CheckinSendEntity } from "../../domain/entities/checkin-send.entity";
import { PushSubscriptionEntity } from "../../domain/entities/push-subscription.entity";
import { CheckinSendRepositoryPort } from "../../domain/ports/checkin-send-repository.port";
import { ClockPort } from "../../domain/ports/clock.port";
import { MemberSettingsRepositoryPort } from "../../domain/ports/member-settings-repository.port";
import { PushSenderPort } from "../../domain/ports/push-sender.port";
import { PushSubscriptionRepositoryPort } from "../../domain/ports/push-subscription-repository.port";
import { CheckinScheduleDomainService } from "../../domain/services/checkin-schedule.service";
import type { CheckinPushPayload } from "../../domain/types/checkin.types";

const CHECKIN_PAYLOAD: CheckinPushPayload = {
  title: "Hellebusch",
  body: "Log today's actions",
  url: "/today",
};

@Injectable()
export class PushCheckinService {
  constructor(
    @Inject(MemberSettingsRepositoryPort)
    private readonly settings: MemberSettingsRepositoryPort,
    @Inject(PushSubscriptionRepositoryPort)
    private readonly subscriptions: PushSubscriptionRepositoryPort,
    @Inject(CheckinSendRepositoryPort)
    private readonly sends: CheckinSendRepositoryPort,
    @Inject(PushSenderPort)
    private readonly sender: PushSenderPort,
    @Inject(ClockPort)
    private readonly clock: ClockPort,
    @Inject(CheckinScheduleDomainService)
    private readonly schedule: CheckinScheduleDomainService,
  ) {}

  async getPushPublicKey(seat: number, endpoint?: string) {
    const current = endpoint
      ? await this.subscriptions.findOne({
          where: { seatEndpoint: { seat, endpoint } },
        })
      : null;
    return {
      publicKey: this.sender.isConfigured() ? this.sender.publicKey() : null,
      subscribed: current !== null,
    };
  }

  async savePushSubscription(
    seat: number,
    input: PushSubscriptionInput,
  ): Promise<Record<string, never>> {
    const existing = await this.subscriptions.findOne({
      where: { seatEndpoint: { seat, endpoint: input.endpoint } },
    });
    const entity = PushSubscriptionEntity.create({
      id: existing?.id ?? createUlid(),
      seat,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      createdAt: existing?.createdAt ?? this.clock.now().toISOString(),
    });
    await this.subscriptions.save(entity);
    return {};
  }

  async deletePushSubscription(
    seat: number,
    endpoint: string,
  ): Promise<Record<string, never>> {
    await this.subscriptions.delete({
      where: { seatEndpoint: { seat, endpoint } },
    });
    return {};
  }

  async sendTestNotification(seat: number, endpoint: string) {
    if (!this.sender.isConfigured()) return { status: "unavailable" } as const;
    const device = await this.subscriptions.findOne({
      where: { seatEndpoint: { seat, endpoint } },
    });
    if (!device) return { status: "expired" } as const;
    try {
      const result = await this.sender.send(device, {
        ...CHECKIN_PAYLOAD,
        body: "Test notification. Tap to open Today.",
      });
      if (result === "gone") {
        await this.deletePushSubscription(seat, endpoint);
        return { status: "expired" } as const;
      }
      return {
        status: result === "sent" ? "accepted" : "unavailable",
      } as const;
    } catch {
      return { status: "failed" } as const;
    }
  }

  async sendDueCheckins(): Promise<void> {
    if (!this.sender.isConfigured()) return;
    const now = this.clock.now();
    for (const member of household) {
      const settings = await this.settings.findOne({
        where: { seat: member.seat },
      });
      if (!settings) continue;
      const timeZone = settings.data.preferences.timeZone;
      const localDate = this.schedule.localDate(timeZone, now);
      for (const slot of this.schedule.dueSlots(timeZone, now)) {
        const subscriptions = await this.subscriptions.findMany({
          where: { seat: member.seat },
        });
        if (!subscriptions.length) continue;
        // Reserve the slot atomically before contacting external providers.
        const claimed = await this.sends.save(
          CheckinSendEntity.create({
            seat: member.seat,
            localDate,
            slot,
            sentAt: now.toISOString(),
          }),
        );
        if (!claimed) continue;
        for (const subscription of subscriptions) {
          try {
            const result = await this.sender.send(
              subscription,
              CHECKIN_PAYLOAD,
            );
            if (result === "gone") {
              await this.deletePushSubscription(
                member.seat,
                subscription.endpoint,
              );
            }
          } catch {
            console.warn("Push check-in failed for one subscription.");
          }
        }
      }
    }
  }
}
