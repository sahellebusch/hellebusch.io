export const checkinSlots = ["morning", "evening"] as const;
export type CheckinSlot = (typeof checkinSlots)[number];

export interface CheckinSendRecord {
  readonly seat: number;
  readonly localDate: string;
  readonly slot: CheckinSlot;
  readonly sentAt: string;
}

export interface CheckinPushPayload {
  readonly title: string;
  readonly body: string;
  readonly url: string;
}
