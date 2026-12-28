import { settings, type Settings } from "@house/contract";
import { SettingsRuleViolationError } from "../errors/settings.error";

export interface MemberSettingsProps {
  readonly seat: number;
  readonly revision: number;
  readonly data: Settings;
}

export class MemberSettingsAggregate {
  readonly seat: number;
  readonly revision: number;
  private readonly snapshot: Settings;

  private constructor(props: MemberSettingsProps) {
    this.seat = props.seat;
    this.revision = props.revision;
    this.snapshot = structuredClone(props.data);
  }

  static create(props: {
    seat: number;
    revision: number;
    data: unknown;
  }): MemberSettingsAggregate {
    if (props.seat !== 1 && props.seat !== 2) {
      throw new SettingsRuleViolationError("Unknown household member.");
    }
    if (!Number.isInteger(props.revision) || props.revision < 0) {
      throw new SettingsRuleViolationError("Invalid member revision.");
    }
    const parsed = settings.safeParse(props.data);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new SettingsRuleViolationError(
        issue?.message ?? "Invalid member settings.",
      );
    }
    return new MemberSettingsAggregate({
      seat: props.seat,
      revision: props.revision,
      data: parsed.data,
    });
  }

  get data(): Settings {
    return structuredClone(this.snapshot);
  }

  replaceData(nextData: unknown): MemberSettingsAggregate {
    return MemberSettingsAggregate.create({
      seat: this.seat,
      revision: this.revision,
      data: nextData,
    });
  }
}
