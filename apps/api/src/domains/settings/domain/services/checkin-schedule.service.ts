import type { CheckinSlot } from "../types/checkin.types";

export class CheckinScheduleDomainService {
  localDate(timeZone: string, at: Date): string {
    return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(at);
  }

  localTime(timeZone: string, at: Date): string {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at);
  }

  dueSlots(timeZone: string, at: Date): CheckinSlot[] {
    const time = this.localTime(timeZone, at);
    const slots: CheckinSlot[] = [];
    if (time === "09:00") slots.push("morning");
    if (time === "19:00") slots.push("evening");
    return slots;
  }
}
