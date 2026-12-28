import { z } from "zod";
import { HealthRuleViolationError } from "../errors/health.error";
import {
  domainAmountSchema,
  domainDoseUnitSchema,
  domainEntityId,
  domainName,
  type DomainRegimenKind,
  type DomainRegimenUnit,
  domainRegimenUnitSchema,
} from "../types/health.types";

const peptideItemSchema = z.strictObject({
  id: domainEntityId,
  kind: z.literal("peptide"),
  name: domainName,
  defaultAmount: domainAmountSchema,
  unit: domainDoseUnitSchema,
  notes: z.string().trim().max(240),
});

const supplementItemSchema = z.strictObject({
  id: domainEntityId,
  kind: z.literal("supplement"),
  name: domainName,
  defaultAmount: domainAmountSchema,
  unit: domainRegimenUnitSchema,
  notes: z.string().trim().max(240),
});

const healthItemSchema = z.discriminatedUnion("kind", [
  peptideItemSchema,
  supplementItemSchema,
]);

export type HealthItemProps = z.infer<typeof healthItemSchema>;

export class HealthItemEntity {
  readonly id: string;
  readonly seat: number;
  readonly kind: DomainRegimenKind;
  readonly name: string;
  readonly defaultAmount: number;
  readonly unit: DomainRegimenUnit;
  readonly notes: string;
  readonly revision: number;

  private constructor(props: {
    seat: number;
    revision: number;
    item: HealthItemProps;
  }) {
    this.id = props.item.id;
    this.seat = props.seat;
    this.kind = props.item.kind;
    this.name = props.item.name;
    this.defaultAmount = props.item.defaultAmount;
    this.unit = props.item.unit;
    this.notes = props.item.notes;
    this.revision = props.revision;
  }

  static create(props: {
    seat: number;
    revision: number;
    item: unknown;
  }): HealthItemEntity {
    const parsed = healthItemSchema.safeParse(props.item);
    if (!parsed.success) {
      throw new HealthRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid health item.",
      );
    }
    return new HealthItemEntity({
      seat: props.seat,
      revision: props.revision,
      item: parsed.data,
    });
  }
}
