export interface HouseholdPreferencesDefaults {
  readonly displayName: string;
  readonly timeZone: string;
  readonly clock: "12h" | "24h";
}

export interface HouseholdRemindersDefaults {
  readonly doseDue: boolean;
  readonly doseMissed: boolean;
  readonly cycleEnding: boolean;
  readonly cycleOff: boolean;
}

export interface HouseholdMemberSettingsDefaults {
  readonly preferences: HouseholdPreferencesDefaults;
  readonly reminders: HouseholdRemindersDefaults;
}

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

export function initialSettings(
  displayName: string,
): HouseholdMemberSettingsDefaults {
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

export function defaultSettingsForSeat(
  seat: number,
): HouseholdMemberSettingsDefaults {
  const member = household.find((row) => row.seat === seat);
  return initialSettings(member?.name ?? `Member ${seat}`);
}
