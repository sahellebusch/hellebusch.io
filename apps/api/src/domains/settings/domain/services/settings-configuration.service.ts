import { reminderLabels, type Input, type Preview } from "@house/contract";
import type { MemberSettingsAggregate } from "../aggregates/member-settings.aggregate";
import { SettingsRuleViolationError } from "../errors/settings.error";

export interface StagedSettingsChange {
  readonly nextAggregate: MemberSettingsAggregate;
  readonly title: string;
  readonly changes: Preview["changes"];
}

export class SettingsConfigurationDomainService {
  previewPreferences(
    aggregate: MemberSettingsAggregate,
    input: Input<"updatePreferences">,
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
    input: Input<"updateReminders">,
  ): StagedSettingsChange {
    const data = aggregate.data;
    const changes = this.applyFieldPatch(data.reminders, input, reminderLabels);
    return this.buildChange(aggregate, data, "Reminder settings", changes);
  }

  private buildChange(
    aggregate: MemberSettingsAggregate,
    nextData: unknown,
    title: string,
    rawChanges: Array<{ label: string; before: string; after: string }>,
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
      changes: changes as Preview["changes"],
    };
  }

  private applyFieldPatch<T extends Record<string, string | boolean>>(
    current: T,
    patch: Partial<T>,
    labels: Record<keyof T, string>,
  ): Array<{ label: string; before: string; after: string }> {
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
