import { z } from "zod";
import { HealthRuleViolationError } from "../errors/health.error";
import { domainAmountSchema, domainEntityId } from "../types/health.types";

const healthMixSchema = z.strictObject({
  id: domainEntityId,
  itemId: domainEntityId,
  vialMg: domainAmountSchema,
  diluentMl: domainAmountSchema,
  mixedAt: z.iso.datetime({ offset: true }),
  beyondUseOn: z.iso.date().nullable(),
  depletedAt: z.iso.datetime({ offset: true }).nullable(),
});

export type HealthMixProps = z.infer<typeof healthMixSchema>;

export class HealthMixEntity {
  readonly id: string;
  readonly seat: number;
  readonly itemId: string;
  readonly vialMg: number;
  readonly diluentMl: number;
  readonly mixedAt: string;
  readonly beyondUseOn: string | null;
  readonly depletedAt: string | null;
  readonly revision: number;

  private constructor(props: {
    seat: number;
    revision: number;
    mix: HealthMixProps;
  }) {
    this.id = props.mix.id;
    this.seat = props.seat;
    this.itemId = props.mix.itemId;
    this.vialMg = props.mix.vialMg;
    this.diluentMl = props.mix.diluentMl;
    this.mixedAt = props.mix.mixedAt;
    this.beyondUseOn = props.mix.beyondUseOn;
    this.depletedAt = props.mix.depletedAt;
    this.revision = props.revision;
  }

  static create(props: {
    seat: number;
    revision: number;
    mix: unknown;
  }): HealthMixEntity {
    const parsed = healthMixSchema.safeParse(props.mix);
    if (!parsed.success) {
      throw new HealthRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid peptide mix.",
      );
    }
    return new HealthMixEntity({
      seat: props.seat,
      revision: props.revision,
      mix: parsed.data,
    });
  }
}
