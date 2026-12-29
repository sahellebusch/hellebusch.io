import type { Settings } from "@house/contract";
import type { MemberSettingsAggregate } from "../../domain/aggregates/member-settings.aggregate";

export function toSettingsContract(
  aggregate: MemberSettingsAggregate,
): Settings {
  const { preferences } = aggregate.data;
  return {
    preferences: {
      displayName: preferences.displayName,
      timeZone: preferences.timeZone,
      clock: preferences.clock,
    },
  };
}
