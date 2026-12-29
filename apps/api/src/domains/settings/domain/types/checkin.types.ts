export const checkinSlots = ["morning", "evening"] as const;
export type CheckinSlot = (typeof checkinSlots)[number];

export interface CheckinPushPayload {
  readonly title: string;
  readonly body: string;
  readonly url: string;
}
