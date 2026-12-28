import type {
  DoseLog,
  HistoryPage,
  Occurrence,
  RegimenKind,
} from "@house/contract";
import type { Where } from "../../../../shared/ddd/repository-query.types";
import type {
  HealthCycleEntity,
  HealthHistoryRecord,
  HealthItemEntity,
  HealthMixEntity,
} from "../entities/health-records.entity";
import type {
  CorrectLogPlan,
  LogDosePlan,
  ReconciliationPlan,
  SkipDosePlan,
} from "../services/regimen.service";

export type HealthScopedWhere = Where<{
  seat: number;
  kind: RegimenKind;
}>;

export type FindManyHealthOptions = {
  where: {
    seat: number;
    kind?: RegimenKind;
  };
};

export interface FindHistoryPageOptions {
  readonly seat: number;
  readonly kind: RegimenKind;
  readonly itemId?: string;
  readonly from?: string;
  readonly to?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

export abstract class HealthRepositoryPort {
  abstract findManyItems(
    options: FindManyHealthOptions,
  ): Promise<HealthItemEntity[]>;
  abstract findManyMixes(options: {
    where: { seat: number };
  }): Promise<HealthMixEntity[]>;
  abstract findManyCycles(
    options: FindManyHealthOptions,
  ): Promise<HealthCycleEntity[]>;
  abstract findManyOccurrences(
    options: FindManyHealthOptions,
  ): Promise<Occurrence[]>;
  abstract findManyLogs(options: FindManyHealthOptions): Promise<DoseLog[]>;
  abstract findHistoryPage(
    options: FindHistoryPageOptions,
  ): Promise<HistoryPage>;

  abstract saveItem(params: {
    entity: HealthItemEntity;
    isNew: boolean;
    expectedRevision: number;
    history: HealthHistoryRecord;
  }): Promise<void>;

  abstract saveMix(params: {
    entity: HealthMixEntity;
    history: HealthHistoryRecord;
  }): Promise<void>;

  abstract saveCycle(params: {
    entity: HealthCycleEntity;
    isNew: boolean;
    expectedRevision: number;
    history: HealthHistoryRecord;
  }): Promise<void>;

  abstract deleteCycle(params: {
    seat: number;
    cycleId: string;
    expectedRevision: number;
    history: HealthHistoryRecord;
  }): Promise<void>;

  abstract applyReconciliation(
    seat: number,
    plan: ReconciliationPlan,
  ): Promise<void>;

  abstract commitDoseLog(seat: number, plan: LogDosePlan): Promise<void>;
  abstract commitSkipDose(seat: number, plan: SkipDosePlan): Promise<void>;
  abstract commitLogCorrection(
    seat: number,
    plan: CorrectLogPlan,
  ): Promise<void>;
}
