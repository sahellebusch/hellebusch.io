import type {
  Where,
  WhereUnique,
} from "../../../../shared/ddd/repository-query.types";
import type { HealthCycleEntity } from "../entities/health-cycle.entity";
import type { HealthHistoryRecord } from "../entities/health-history.entity";
import type { HealthItemEntity } from "../entities/health-item.entity";
import type { HealthMixEntity } from "../entities/health-mix.entity";
import type {
  CorrectLogPlan,
  LogDosePlan,
  ReconciliationPlan,
  SkipDosePlan,
} from "../services/regimen.service";
import type {
  DomainRegimenKind,
  HealthDoseLogRecord,
  HealthHistoryPageRecord,
  HealthOccurrenceRecord,
} from "../types/health.types";

export type HealthMemberWhere = {
  readonly seat: number;
} & Where<{
  kind: DomainRegimenKind;
}>;

export type HealthMixWhere = {
  readonly seat: number;
} & Where<{
  itemId: string;
}>;

export type HealthHistoryWhere = {
  readonly seat: number;
  readonly kind: DomainRegimenKind;
} & Where<{
  itemId: string;
  from: string;
  to: string;
}>;

export type HealthCycleWhereUnique = WhereUnique<{
  id: string;
}>;

export type FindManyHealthItemsOptions = {
  readonly where: HealthMemberWhere;
};

export type FindManyHealthMixesOptions = {
  readonly where: HealthMixWhere;
};

export type FindManyHealthCyclesOptions = {
  readonly where: HealthMemberWhere;
};

export type FindManyHealthOccurrencesOptions = {
  readonly where: HealthMemberWhere;
};

export type FindManyHealthLogsOptions = {
  readonly where: HealthMemberWhere;
};

export type FindManyHealthHistoryOptions = {
  readonly where: HealthHistoryWhere;
  readonly cursor?: string;
  readonly limit?: number;
};

export abstract class HealthRepositoryPort {
  abstract findManyItems(
    options: FindManyHealthItemsOptions,
  ): Promise<HealthItemEntity[]>;
  abstract findManyMixes(
    options: FindManyHealthMixesOptions,
  ): Promise<HealthMixEntity[]>;
  abstract findManyCycles(
    options: FindManyHealthCyclesOptions,
  ): Promise<HealthCycleEntity[]>;
  abstract findManyOccurrences(
    options: FindManyHealthOccurrencesOptions,
  ): Promise<HealthOccurrenceRecord[]>;
  abstract findManyLogs(
    options: FindManyHealthLogsOptions,
  ): Promise<HealthDoseLogRecord[]>;
  abstract findManyHistory(
    options: FindManyHealthHistoryOptions,
  ): Promise<HealthHistoryPageRecord>;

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
    mixDependency?: {
      mixId: string;
      revision: number;
    };
  }): Promise<void>;

  abstract commitConfirmedCycle(params: {
    entity: HealthCycleEntity;
    isNew: boolean;
    expectedRevision: number;
    history: HealthHistoryRecord;
    newItem?: {
      entity: HealthItemEntity;
      history: HealthHistoryRecord;
    };
    newMix?: {
      entity: HealthMixEntity;
      history: HealthHistoryRecord;
    };
    mixDependency?: {
      mixId: string;
      revision: number;
    };
  }): Promise<void>;

  abstract deleteCycle(params: {
    where: HealthCycleWhereUnique;
    seat: number;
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
