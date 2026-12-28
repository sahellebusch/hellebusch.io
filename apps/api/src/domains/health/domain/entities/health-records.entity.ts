import {
  cycle as cycleSchema,
  item as itemSchema,
  mix as mixSchema,
  type Cycle,
  type HistoryEvent,
  type Item,
  type Mix,
  type RegimenKind,
  type RegimenUnit,
} from "@house/contract";
import { HealthRuleViolationError } from "../errors/health.error";

export class HealthItemEntity {
  readonly id: string;
  readonly seat: number;
  readonly kind: RegimenKind;
  readonly name: string;
  readonly defaultAmount: number;
  readonly unit: RegimenUnit;
  readonly notes: string;
  readonly revision: number;

  private constructor(props: {
    id: string;
    seat: number;
    item: Item;
    revision: number;
  }) {
    this.id = props.id;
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
    const parsed = itemSchema.safeParse(props.item);
    if (!parsed.success) {
      throw new HealthRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid health item.",
      );
    }
    return new HealthItemEntity({
      id: parsed.data.id,
      seat: props.seat,
      item: parsed.data,
      revision: props.revision,
    });
  }

  toContract(): Item {
    if (this.kind === "peptide") {
      return {
        id: this.id,
        kind: "peptide",
        name: this.name,
        defaultAmount: this.defaultAmount,
        unit: this.unit as "mg" | "mcg",
        notes: this.notes,
      };
    }
    return {
      id: this.id,
      kind: "supplement",
      name: this.name,
      defaultAmount: this.defaultAmount,
      unit: this.unit,
      notes: this.notes,
    };
  }
}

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

  private constructor(props: { seat: number; revision: number; mix: Mix }) {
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
    const parsed = mixSchema.safeParse(props.mix);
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

  toContract(): Mix {
    return {
      id: this.id,
      itemId: this.itemId,
      vialMg: this.vialMg,
      diluentMl: this.diluentMl,
      mixedAt: this.mixedAt,
      beyondUseOn: this.beyondUseOn,
      depletedAt: this.depletedAt,
    };
  }
}

export class HealthCycleEntity {
  readonly id: string;
  readonly seat: number;
  readonly itemId: string | null;
  readonly revision: number;
  private readonly snapshot: Cycle;

  private constructor(props: {
    id: string;
    seat: number;
    itemId: string | null;
    revision: number;
    cycle: Cycle;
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
    const parsed = cycleSchema.safeParse(props.cycle);
    if (!parsed.success) {
      throw new HealthRuleViolationError(
        parsed.error.issues[0]?.message ?? "Invalid schedule.",
      );
    }
    return new HealthCycleEntity({
      id: props.id,
      seat: props.seat,
      itemId: props.itemId,
      revision: props.revision,
      cycle: parsed.data,
    });
  }

  get kind(): RegimenKind {
    return this.snapshot.kind;
  }

  get name(): string {
    return this.snapshot.name;
  }

  toContract(): Cycle {
    return structuredClone(this.snapshot);
  }
}

export interface HealthHistoryRecord {
  readonly id: string;
  readonly seat: number;
  readonly regimen: RegimenKind;
  readonly kind: HistoryEvent["kind"];
  readonly at: string;
  readonly summary: string;
  readonly itemId: string | null;
}
