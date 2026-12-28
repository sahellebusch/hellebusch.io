import { z } from "zod";
import { SettingsRuleViolationError } from "../errors/settings.error";
import { checkinSlots, type CheckinSlot } from "../types/checkin.types";

const checkinSendSchema = z.strictObject({
  localDate: z.iso.date(),
  slot: z.enum(checkinSlots),
  sentAt: z.iso.datetime({ offset: true }),
});

export class CheckinSendEntity {
  readonly seat: number;
  readonly localDate: string;
  readonly slot: CheckinSlot;
  readonly sentAt: string;

  private constructor(props: {
    seat: number;
    localDate: string;
    slot: CheckinSlot;
    sentAt: string;
  }) {
    this.seat = props.seat;
    this.localDate = props.localDate;
    this.slot = props.slot;
    this.sentAt = props.sentAt;
  }

  static create(props: {
    seat: number;
    localDate: string;
    slot: CheckinSlot;
    sentAt: string;
  }): CheckinSendEntity {
    if (props.seat !== 1 && props.seat !== 2) {
      throw new SettingsRuleViolationError("Unknown household member.");
    }
    const parsed = checkinSendSchema.safeParse({
      localDate: props.localDate,
      slot: props.slot,
      sentAt: props.sentAt,
    });
    if (!parsed.success) {
      throw new SettingsRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid check-in send.",
      );
    }
    return new CheckinSendEntity({
      seat: props.seat,
      ...parsed.data,
    });
  }
}
