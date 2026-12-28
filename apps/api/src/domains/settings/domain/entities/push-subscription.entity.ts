import { z } from "zod";
import { SettingsRuleViolationError } from "../errors/settings.error";

const pushSubscriptionSchema = z.strictObject({
  endpoint: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .refine((value) => {
      const url = new URL(value);
      return (
        !url.username &&
        !url.password &&
        !url.port &&
        !url.hash &&
        /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)*notify\.windows\.com)$/.test(
          url.hostname,
        )
      );
    }, "Unsupported push service."),
  p256dh: z.base64url().length(87),
  auth: z.base64url().length(22),
  createdAt: z.iso.datetime({ offset: true }),
});

export class PushSubscriptionEntity {
  readonly id: string;
  readonly seat: number;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly createdAt: string;

  private constructor(props: {
    id: string;
    seat: number;
    endpoint: string;
    p256dh: string;
    auth: string;
    createdAt: string;
  }) {
    this.id = props.id;
    this.seat = props.seat;
    this.endpoint = props.endpoint;
    this.p256dh = props.p256dh;
    this.auth = props.auth;
    this.createdAt = props.createdAt;
  }

  static create(props: {
    id: string;
    seat: number;
    endpoint: string;
    p256dh: string;
    auth: string;
    createdAt: string;
  }): PushSubscriptionEntity {
    if (!z.ulid().safeParse(props.id).success) {
      throw new SettingsRuleViolationError(
        "Invalid push subscription identifier.",
      );
    }
    if (props.seat !== 1 && props.seat !== 2) {
      throw new SettingsRuleViolationError("Unknown household member.");
    }
    const parsed = pushSubscriptionSchema.safeParse({
      endpoint: props.endpoint,
      p256dh: props.p256dh,
      auth: props.auth,
      createdAt: props.createdAt,
    });
    if (!parsed.success) {
      throw new SettingsRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid push subscription.",
      );
    }
    return new PushSubscriptionEntity({
      id: props.id,
      seat: props.seat,
      ...parsed.data,
    });
  }
}
