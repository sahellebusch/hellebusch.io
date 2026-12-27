import { settings, type Settings } from "@house/contract";
import { MemberRuleViolationError } from "../errors/member-state.error";

export class MemberStateAggregate {
  readonly seat: number;
  readonly revision: number;
  private readonly snapshot: Settings;

  private constructor(seat: number, revision: number, snapshot: Settings) {
    this.seat = seat;
    this.revision = revision;
    this.snapshot = snapshot;
  }

  static create(props: {
    seat: number;
    revision: number;
    data: unknown;
  }): MemberStateAggregate {
    const parsed = settings.safeParse(structuredClone(props.data));
    if (!parsed.success) {
      throw new MemberRuleViolationError(
        "Check the dates, times and schedule limit (32). Nothing changed.",
        { metadata: { issues: parsed.error.issues } },
      );
    }
    return new MemberStateAggregate(props.seat, props.revision, parsed.data);
  }

  get data(): Settings {
    return structuredClone(this.snapshot);
  }

  replaceData(nextData: unknown): MemberStateAggregate {
    return MemberStateAggregate.create({
      seat: this.seat,
      revision: this.revision,
      data: nextData,
    });
  }
}
