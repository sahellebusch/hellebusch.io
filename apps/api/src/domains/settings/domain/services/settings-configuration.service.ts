import {
  MEMBER_REMINDER_LABELS,
  type MemberPreferences,
  type MemberReminders,
  type MemberSettingsAggregate,
} from "../aggregates/member-settings.aggregate";
import { SettingsRuleViolationError } from "../errors/settings.error";

export interface SettingsPreviewChange {
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

export interface StagedSettingsChange {
  readonly nextAggregate: MemberSettingsAggregate;
  readonly title: string;
  readonly changes: [SettingsPreviewChange, ...SettingsPreviewChange[]];
}

export class SettingsConfigurationDomainService {
  previewPreferences(
    aggregate: MemberSettingsAggregate,
    input: Partial<MemberPreferences>,
  ): StagedSettingsChange {
    const data = aggregate.data;
    const changes = this.applyFieldPatch(data.preferences, input, {
      displayName: "Display name",
      timeZone: "Time zone",
      clock: "Clock",
    });
    return this.buildChange(aggregate, data, "Personal preferences", changes);
  }

  previewReminders(
    aggregate: MemberSettingsAggregate,
    input: Partial<MemberReminders>,
  ): StagedSettingsChange {
    const data = aggregate.data;
    const changes = this.applyFieldPatch(
      data.reminders,
      input,
      MEMBER_REMINDER_LABELS,
    );
    return this.buildChange(aggregate, data, "Reminder settings", changes);
  }

  private buildChange(
    aggregate: MemberSettingsAggregate,
    nextData: unknown,
    title: string,
    rawChanges: SettingsPreviewChange[],
  ): StagedSettingsChange {
    const nextAggregate = aggregate.replaceData(nextData);
    const changes = rawChanges.filter((field) => field.before !== field.after);
    if (!changes.length) {
      throw new SettingsRuleViolationError(
        "That matches your current settings. Nothing changed.",
      );
    }
    return {
      nextAggregate,
      title,
      changes: changes as [SettingsPreviewChange, ...SettingsPreviewChange[]],
    };
  }

  private applyFieldPatch<T extends Record<string, string | boolean>>(
    current: T,
    patch: Partial<T>,
    labels: Record<keyof T, string>,
  ): SettingsPreviewChange[] {
    const format = (value: string | boolean) =>
      typeof value === "boolean" ? (value ? "On" : "Off") : value;
    const entries = (
      Object.entries(patch) as Array<[keyof T, T[keyof T] | undefined]>
    ).filter(([, value]) => value !== undefined);
    const changes = entries.map(([key, value]) => ({
      label: labels[key],
      before: format(current[key]),
      after: format(value!),
    }));
    for (const [key, value] of entries) {
      current[key] = value!;
    }
    return changes;
  }
}
