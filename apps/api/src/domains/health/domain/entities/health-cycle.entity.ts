import { z } from "zod";
import { HealthRuleViolationError } from "../errors/health.error";
import {
  domainAmountSchema,
  type DomainCycleSchedule,
  domainDaysSchema,
  domainEntityId,
  domainName,
  type DomainRegimenKind,
  domainRegimenKindSchema,
  domainRegimenUnitSchema,
  domainWeekdays,
} from "../types/health.types";

const unique = (values: unknown[]) => new Set(values).size === values.length;

const healthCycleSchema = z
  .strictObject({
    kind: domainRegimenKindSchema,
    name: domainName,
    times: z
      .array(z.iso.time({ precision: -1 }))
      .min(1)
      .max(8)
      .refine(unique),
    pattern: z.union([
      z.literal("daily"),
      z.strictObject({ every: domainDaysSchema }),
      z.strictObject({
        days: z.array(z.enum(domainWeekdays)).min(1).max(7).refine(unique),
      }),
    ]),
    start: z.iso.date(),
    end: z.iso.date().nullable(),
    window: z
      .strictObject({ on: domainDaysSchema, off: domainDaysSchema })
      .nullable(),
    item: domainName.optional(),
    dose: domainAmountSchema.optional(),
    unit: domainRegimenUnitSchema.optional(),
  })
  .refine(
    (c) => !c.end || c.end >= c.start,
    "End date must not precede the start.",
  )
  .refine(
    (c) =>
      c.kind !== "peptide" || !c.unit || c.unit === "mg" || c.unit === "mcg",
    "Peptide amounts use mg or mcg.",
  );

export class HealthCycleEntity {
  readonly id: string;
  readonly seat: number;
  readonly itemId: string | null;
  readonly revision: number;
  private readonly snapshot: DomainCycleSchedule;

  private constructor(props: {
    id: string;
    seat: number;
    itemId: string | null;
    revision: number;
    cycle: DomainCycleSchedule;
  }) {
    this.id = props.id;
    this.seat = props.seat;
    this.itemId = props.itemId;
    this.revision = props.revision;
    this.snapshot = structuredClone(props.cycle);
  }

  static create(props: {
    id: string;
    seat: number;
    itemId: string | null;
    revision: number;
    cycle: unknown;
  }): HealthCycleEntity {
    const idParsed = domainEntityId.safeParse(props.id);
    if (!idParsed.success) {
      throw new HealthRuleViolationError("Invalid schedule identifier.");
    }
    if (
      props.itemId !== null &&
      !domainEntityId.safeParse(props.itemId).success
    ) {
      throw new HealthRuleViolationError("Invalid item identifier.");
    }
    const parsed = healthCycleSchema.safeParse(props.cycle);
    if (!parsed.success) {
      throw new HealthRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid schedule.",
      );
    }
    return new HealthCycleEntity({
      id: idParsed.data,
      seat: props.seat,
      itemId: props.itemId,
      revision: props.revision,
      cycle: parsed.data,
    });
  }

  get kind(): DomainRegimenKind {
    return this.snapshot.kind;
  }

  get name(): string {
    return this.snapshot.name;
  }

  get schedule(): DomainCycleSchedule {
    return structuredClone(this.snapshot);
  }
}
