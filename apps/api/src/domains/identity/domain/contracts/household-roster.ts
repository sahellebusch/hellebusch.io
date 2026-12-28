import type { Settings } from "@house/contract";

// Fixed login identities are independent of editable display names.
export const household = [
  { seat: 1, username: "sean", name: "Sean Hellebusch" },
  { seat: 2, username: "kelly", name: "Kelly Hellebusch" },
] as const;

export type Username = (typeof household)[number]["username"];

export function findHouseholdMember(username: string) {
  const normalized = username.trim().toLowerCase();
  return household.find((member) => member.username === normalized);
}

export function initialSettings(displayName: string): Settings {
  return {
    preferences: { displayName, timeZone: "America/Boise", clock: "12h" },
    reminders: {
      doseDue: true,
      doseMissed: false,
      cycleEnding: true,
      cycleOff: true,
    },
  };
}

export function defaultSettingsForSeat(seat: number): Settings {
  const member = household.find((row) => row.seat === seat);
  return initialSettings(member?.name ?? `Member ${seat}`);
}
