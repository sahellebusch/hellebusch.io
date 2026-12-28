import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  desc,
  eq,
  lt,
  sql,
  type InferSelectModel,
} from "drizzle-orm";
import {
  healthCycles,
  healthDoseLogs,
  healthHistory,
  healthItems,
  healthMixes,
  healthOccurrences,
} from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { createUlid } from "../../../../shared/ddd/ulid";
import { HealthCycleEntity } from "../../domain/entities/health-cycle.entity";
import type { HealthHistoryRecord } from "../../domain/entities/health-history.entity";
import { HealthItemEntity } from "../../domain/entities/health-item.entity";
import { HealthMixEntity } from "../../domain/entities/health-mix.entity";
import {
  HealthRuleViolationError,
  StaleHealthRevisionError,
} from "../../domain/errors/health.error";
import {
  type FindManyHealthCyclesOptions,
  type FindManyHealthHistoryOptions,
  type FindManyHealthItemsOptions,
  type FindManyHealthLogsOptions,
  type FindManyHealthMixesOptions,
  type FindManyHealthOccurrencesOptions,
  type HealthCycleWhereUnique,
  HealthRepositoryPort,
} from "../../domain/ports/health-repository.port";
import type {
  CorrectLogPlan,
  LogDosePlan,
  ReconciliationPlan,
  SkipDosePlan,
} from "../../domain/services/regimen.service";
import {
  domainAmountToMg,
  type DomainDoseUnit,
  type HealthDoseLogRecord,
  type HealthHistoryEventRecord,
  type HealthHistoryPageRecord,
  type HealthOccurrenceRecord,
} from "../../domain/types/health.types";

type ItemRow = InferSelectModel<typeof healthItems>;
type MixRow = InferSelectModel<typeof healthMixes>;
type CycleRow = InferSelectModel<typeof healthCycles>;
type OccurrenceRow = InferSelectModel<typeof healthOccurrences>;
type DoseLogRow = InferSelectModel<typeof healthDoseLogs>;
type HistoryRow = InferSelectModel<typeof healthHistory>;

@Injectable()
export class DrizzleHealthAdapter extends HealthRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async findManyItems({
    where,
  }: FindManyHealthItemsOptions): Promise<HealthItemEntity[]> {
    const conditions = [eq(healthItems.seat, where.seat)];
    if (where.kind) conditions.push(eq(healthItems.kind, where.kind));
    const rows = await this.database.db
      .select()
      .from(healthItems)
      .where(and(...conditions))
      .orderBy(asc(healthItems.seq));
    return rows.map((row) => this.toItemDomain(row));
  }

  async findManyMixes({
    where,
  }: FindManyHealthMixesOptions): Promise<HealthMixEntity[]> {
    const conditions = [eq(healthMixes.seat, where.seat)];
    if (where.itemId) conditions.push(eq(healthMixes.itemId, where.itemId));
    const rows = await this.database.db
      .select()
      .from(healthMixes)
      .where(and(...conditions))
      .orderBy(asc(healthMixes.seq));
    return rows.map((row) => this.toMixDomain(row));
  }

  async findManyCycles({
    where,
  }: FindManyHealthCyclesOptions): Promise<HealthCycleEntity[]> {
    const conditions = [eq(healthCycles.seat, where.seat)];
    if (where.kind) conditions.push(eq(healthCycles.kind, where.kind));
    const rows = await this.database.db
      .select({
        cycle: healthCycles,
        itemName: healthItems.name,
      })
      .from(healthCycles)
      .leftJoin(healthItems, eq(healthCycles.itemId, healthItems.id))
      .where(and(...conditions))
      .orderBy(asc(healthCycles.seq));
    return rows.map(({ cycle, itemName }) =>
      this.toCycleDomain(cycle, itemName),
    );
  }

  async findManyOccurrences({
    where,
  }: FindManyHealthOccurrencesOptions): Promise<HealthOccurrenceRecord[]> {
    const conditions = [eq(healthOccurrences.seat, where.seat)];
    if (where.kind) conditions.push(eq(healthOccurrences.kind, where.kind));
    const rows = await this.database.db
      .select()
      .from(healthOccurrences)
      .where(and(...conditions))
      .orderBy(asc(healthOccurrences.dueOn), asc(healthOccurrences.time));
    return rows.map((row) => this.toOccurrenceDomain(row));
  }

  async findManyLogs({
    where,
  }: FindManyHealthLogsOptions): Promise<HealthDoseLogRecord[]> {
    const conditions = [eq(healthDoseLogs.seat, where.seat)];
    if (where.kind) conditions.push(eq(healthDoseLogs.kind, where.kind));
    const rows = await this.database.db
      .select()
      .from(healthDoseLogs)
      .where(and(...conditions))
      .orderBy(asc(healthDoseLogs.seq));
    return rows.map((row) => this.toLogDomain(row));
  }

  async findManyHistory({
    where,
    cursor,
    limit: requestedLimit,
  }: FindManyHealthHistoryOptions): Promise<HealthHistoryPageRecord> {
    const limit = requestedLimit ?? 40;
    const conditions = [
      eq(healthHistory.seat, where.seat),
      eq(healthHistory.regimen, where.kind),
    ];
    if (where.itemId) {
      conditions.push(eq(healthHistory.itemId, where.itemId));
    }
    if (where.from) {
      conditions.push(sql`substr(${healthHistory.at}, 1, 10) >= ${where.from}`);
    }
    if (where.to) {
      conditions.push(sql`substr(${healthHistory.at}, 1, 10) <= ${where.to}`);
    }
    if (cursor) {
      const cursorSeq = Number(cursor);
      if (Number.isInteger(cursorSeq) && cursorSeq > 0) {
        conditions.push(lt(healthHistory.seq, cursorSeq));
      }
    }

    const rows = await this.database.db
      .select()
      .from(healthHistory)
      .where(and(...conditions))
      .orderBy(desc(healthHistory.seq))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const items = pageRows.map((row) => this.toHistoryDomain(row));
    const last = pageRows.at(-1);
    return hasMore && last
      ? { items, nextCursor: String(last.seq) }
      : { items };
  }

  async saveItem(params: {
    entity: HealthItemEntity;
    isNew: boolean;
    expectedRevision: number;
    history: HealthHistoryRecord;
  }): Promise<void> {
    const record = this.toItemRecord(params.entity);
    await this.database.db.transaction(async (tx) => {
      if (params.isNew) {
        const inserted = await tx
          .insert(healthItems)
          .values({
            ...record,
            revision: 1,
          })
          .onConflictDoNothing()
          .returning({ id: healthItems.id });
        if (inserted.length !== 1) {
          throw new StaleHealthRevisionError();
        }
      } else {
        const updated = await tx
          .update(healthItems)
          .set({
            defaultAmount: record.defaultAmount,
            unit: record.unit,
            notes: record.notes,
            revision: sql`${healthItems.revision} + 1`,
          })
          .where(
            and(
              eq(healthItems.id, record.id),
              eq(healthItems.seat, record.seat),
              eq(healthItems.revision, params.expectedRevision),
            ),
          )
          .returning({ id: healthItems.id });
        if (updated.length !== 1) {
          throw new StaleHealthRevisionError();
        }
      }

      await tx
        .insert(healthHistory)
        .values(this.toHistoryRecord(params.history));
    });
  }

  async saveMix(params: {
    entity: HealthMixEntity;
    history: HealthHistoryRecord;
  }): Promise<void> {
    const record = this.toMixRecord(params.entity);
    await this.database.db.transaction(async (tx) => {
      const [item] = await tx
        .select({ id: healthItems.id, kind: healthItems.kind })
        .from(healthItems)
        .where(
          and(
            eq(healthItems.id, record.itemId),
            eq(healthItems.seat, record.seat),
          ),
        )
        .limit(1);
      if (item?.kind !== "peptide") {
        throw new StaleHealthRevisionError();
      }
      await tx.insert(healthMixes).values({
        ...record,
        revision: 1,
      });
      await tx
        .insert(healthHistory)
        .values(this.toHistoryRecord(params.history));
    });
  }

  async saveCycle(params: {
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
      vialMg: number;
      diluentMl: number;
      today: string;
    };
  }): Promise<void> {
    const record = this.toCycleRecord(params.entity);
    await this.database.db.transaction(async (tx) => {
      const historyRows: Array<ReturnType<typeof this.toHistoryRecord>> = [];

      if (params.mixDependency) {
        const dep = params.mixDependency;
        const [mix] = await tx
          .select()
          .from(healthMixes)
          .where(
            and(
              eq(healthMixes.id, dep.mixId),
              eq(healthMixes.seat, record.seat),
            ),
          )
          .limit(1);
        if (
          !mix ||
          mix.depletedAt !== null ||
          mix.vialMg !== dep.vialMg ||
          mix.diluentMl !== dep.diluentMl ||
          (mix.beyondUseOn !== null && mix.beyondUseOn < dep.today)
        ) {
          throw new StaleHealthRevisionError();
        }
        const logs = await tx
          .select({
            amount: healthDoseLogs.amount,
            unit: healthDoseLogs.unit,
          })
          .from(healthDoseLogs)
          .where(
            and(
              eq(healthDoseLogs.seat, record.seat),
              eq(healthDoseLogs.mixId, dep.mixId),
              eq(healthDoseLogs.status, "taken"),
              sql`${healthDoseLogs.voidedAt} is null`,
            ),
          );
        const usedMg = logs.reduce((sum, log) => {
          if (log.amount && (log.unit === "mg" || log.unit === "mcg")) {
            return (
              sum + domainAmountToMg(log.amount, log.unit as DomainDoseUnit)
            );
          }
          return sum;
        }, 0);
        if (mix.vialMg - usedMg <= 0) {
          throw new StaleHealthRevisionError();
        }
      }

      if (params.newItem) {
        const itemRecord = this.toItemRecord(params.newItem.entity);
        const insertedItem = await tx
          .insert(healthItems)
          .values({
            ...itemRecord,
            revision: 1,
          })
          .onConflictDoNothing()
          .returning({ id: healthItems.id });
        if (insertedItem.length !== 1) {
          throw new StaleHealthRevisionError();
        }
        historyRows.push(this.toHistoryRecord(params.newItem.history));
      } else if (record.itemId) {
        const [item] = await tx
          .select({ id: healthItems.id })
          .from(healthItems)
          .where(
            and(
              eq(healthItems.id, record.itemId),
              eq(healthItems.seat, record.seat),
            ),
          )
          .limit(1);
        if (!item) {
          throw new StaleHealthRevisionError();
        }
      }

      if (params.newMix) {
        const mixRecord = this.toMixRecord(params.newMix.entity);
        await tx.insert(healthMixes).values({
          ...mixRecord,
          revision: 1,
        });
        historyRows.push(this.toHistoryRecord(params.newMix.history));
      }

      if (params.isNew) {
        const inserted = await tx
          .insert(healthCycles)
          .values({
            ...record,
            revision: 1,
          })
          .onConflictDoNothing()
          .returning({ id: healthCycles.id });
        if (inserted.length !== 1) {
          throw new StaleHealthRevisionError();
        }
      } else {
        const updated = await tx
          .update(healthCycles)
          .set({
            itemId: record.itemId,
            times: record.times,
            pattern: record.pattern,
            startDate: record.startDate,
            endDate: record.endDate,
            windowOn: record.windowOn,
            windowOff: record.windowOff,
            dose: record.dose,
            unit: record.unit,
            revision: sql`${healthCycles.revision} + 1`,
          })
          .where(
            and(
              eq(healthCycles.id, record.id),
              eq(healthCycles.seat, record.seat),
              eq(healthCycles.revision, params.expectedRevision),
            ),
          )
          .returning({ id: healthCycles.id });
        if (updated.length !== 1) {
          throw new StaleHealthRevisionError();
        }
      }

      historyRows.push(this.toHistoryRecord(params.history));
      await tx.insert(healthHistory).values(historyRows);
    });
  }

  async deleteCycle(params: {
    where: HealthCycleWhereUnique;
    seat: number;
    expectedRevision: number;
    history: HealthHistoryRecord;
  }): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(healthCycles)
        .where(
          and(
            eq(healthCycles.id, params.where.id),
            eq(healthCycles.seat, params.seat),
            eq(healthCycles.revision, params.expectedRevision),
          ),
        )
        .returning({ id: healthCycles.id });
      if (deleted.length !== 1) {
        throw new StaleHealthRevisionError();
      }
      await tx
        .insert(healthHistory)
        .values(this.toHistoryRecord(params.history));
    });
  }

  async applyReconciliation(
    seat: number,
    plan: ReconciliationPlan,
  ): Promise<void> {
    if (!plan.markMissedIds.length && !plan.newOccurrences.length) {
      return;
    }

    await this.database.db.transaction(async (tx) => {
      const historyRows: Array<ReturnType<typeof this.toHistoryRecord>> = [];

      for (const target of plan.markMissedIds) {
        const updated = await tx
          .update(healthOccurrences)
          .set({ status: "missed" })
          .where(
            and(
              eq(healthOccurrences.id, target.id),
              eq(healthOccurrences.seat, seat),
              eq(healthOccurrences.status, "due"),
            ),
          )
          .returning({ id: healthOccurrences.id });
        if (updated.length === 1) {
          historyRows.push({
            id: createUlid(),
            seat,
            regimen: target.kind,
            kind: "missed",
            at: plan.stamp,
            summary: `Missed ${target.cycleName} on ${target.dueOn}`,
            itemId: target.itemId,
          });
        }
      }

      if (plan.newOccurrences.length > 0) {
        const inserted = await tx
          .insert(healthOccurrences)
          .values(
            plan.newOccurrences.map((occ) => ({
              id: occ.id,
              seat,
              kind: occ.kind,
              cycleName: occ.cycleName,
              itemId: occ.itemId,
              dueOn: occ.dueOn,
              time: occ.time,
              amount: occ.amount,
              unit: occ.unit,
              status: occ.status,
            })),
          )
          .onConflictDoNothing()
          .returning();

        for (const occ of inserted) {
          if (occ.status === "missed") {
            historyRows.push({
              id: createUlid(),
              seat,
              regimen: occ.kind,
              kind: "missed",
              at: plan.stamp,
              summary: `Missed ${occ.cycleName} on ${occ.dueOn}`,
              itemId: occ.itemId,
            });
          }
        }
      }

      if (historyRows.length > 0) {
        await tx.insert(healthHistory).values(historyRows);
      }
    });
  }

  async commitDoseLog(seat: number, plan: LogDosePlan): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      if (plan.occurrenceIdToComplete) {
        const updated = await tx
          .update(healthOccurrences)
          .set({ status: "done" })
          .where(
            and(
              eq(healthOccurrences.id, plan.occurrenceIdToComplete),
              eq(healthOccurrences.seat, seat),
              eq(healthOccurrences.status, "due"),
            ),
          )
          .returning({ id: healthOccurrences.id });
        if (updated.length !== 1) {
          throw new HealthRuleViolationError("That dose is already logged.");
        }
      }

      await tx
        .insert(healthDoseLogs)
        .values(this.toLogRecord(seat, plan.kind, plan.log));

      if (plan.depletedMix) {
        await tx
          .update(healthMixes)
          .set({
            depletedAt: plan.depletedMix.depletedAt,
            revision: sql`${healthMixes.revision} + 1`,
          })
          .where(
            and(
              eq(healthMixes.id, plan.depletedMix.id),
              eq(healthMixes.seat, seat),
            ),
          );
      }

      await tx.insert(healthHistory).values(this.toHistoryRecord(plan.history));
    });
  }

  async commitSkipDose(seat: number, plan: SkipDosePlan): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const updated = await tx
        .update(healthOccurrences)
        .set({ status: "skipped" })
        .where(
          and(
            eq(healthOccurrences.id, plan.occurrenceIdToSkip),
            eq(healthOccurrences.seat, seat),
            eq(healthOccurrences.status, "due"),
          ),
        )
        .returning({ id: healthOccurrences.id });
      if (updated.length !== 1) {
        throw new HealthRuleViolationError("That dose is already logged.");
      }

      await tx
        .insert(healthDoseLogs)
        .values(this.toLogRecord(seat, plan.kind, plan.log));
      await tx.insert(healthHistory).values(this.toHistoryRecord(plan.history));
    });
  }

  async commitLogCorrection(seat: number, plan: CorrectLogPlan): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const voided = await tx
        .update(healthDoseLogs)
        .set({ voidedAt: plan.voidedAt })
        .where(
          and(
            eq(healthDoseLogs.id, plan.voidedLogId),
            eq(healthDoseLogs.seat, seat),
            sql`${healthDoseLogs.voidedAt} is null`,
          ),
        )
        .returning({ id: healthDoseLogs.id });
      if (voided.length !== 1) {
        throw new HealthRuleViolationError("That log was not found.");
      }

      if (plan.replacementLog) {
        await tx
          .insert(healthDoseLogs)
          .values(this.toLogRecord(seat, plan.kind, plan.replacementLog));
      }

      if (plan.occurrenceTransition) {
        await tx
          .update(healthOccurrences)
          .set({ status: plan.occurrenceTransition.status })
          .where(
            and(
              eq(healthOccurrences.id, plan.occurrenceTransition.id),
              eq(healthOccurrences.seat, seat),
            ),
          );
      }

      if (plan.depletedMix) {
        await tx
          .update(healthMixes)
          .set({
            depletedAt: plan.depletedMix.depletedAt,
            revision: sql`${healthMixes.revision} + 1`,
          })
          .where(
            and(
              eq(healthMixes.id, plan.depletedMix.id),
              eq(healthMixes.seat, seat),
            ),
          );
      }

      await tx.insert(healthHistory).values(this.toHistoryRecord(plan.history));
    });
  }

  private toItemDomain(record: ItemRow): HealthItemEntity {
    return HealthItemEntity.create({
      seat: record.seat,
      revision: record.revision,
      item: {
        id: record.id,
        kind: record.kind,
        name: record.name,
        defaultAmount: record.defaultAmount,
        unit: record.unit,
        notes: record.notes,
      },
    });
  }

  private toItemRecord(entity: HealthItemEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      kind: entity.kind,
      name: entity.name,
      nameKey: entity.name.toLowerCase(),
      defaultAmount: entity.defaultAmount,
      unit: entity.unit,
      notes: entity.notes,
    };
  }

  private toMixDomain(record: MixRow): HealthMixEntity {
    return HealthMixEntity.create({
      seat: record.seat,
      revision: record.revision,
      mix: {
        id: record.id,
        itemId: record.itemId,
        vialMg: record.vialMg,
        diluentMl: record.diluentMl,
        mixedAt: record.mixedAt,
        beyondUseOn: record.beyondUseOn,
        depletedAt: record.depletedAt,
      },
    });
  }

  private toMixRecord(entity: HealthMixEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      itemId: entity.itemId,
      vialMg: entity.vialMg,
      diluentMl: entity.diluentMl,
      mixedAt: entity.mixedAt,
      beyondUseOn: entity.beyondUseOn,
      depletedAt: entity.depletedAt,
    };
  }

  private toCycleDomain(
    record: CycleRow,
    itemName: string | null,
  ): HealthCycleEntity {
    return HealthCycleEntity.create({
      id: record.id,
      seat: record.seat,
      itemId: record.itemId,
      revision: record.revision,
      cycle: {
        kind: record.kind,
        name: record.name,
        times: record.times,
        pattern: record.pattern,
        start: record.startDate,
        end: record.endDate,
        window:
          record.windowOn !== null && record.windowOff !== null
            ? { on: record.windowOn, off: record.windowOff }
            : null,
        ...(itemName ? { item: itemName } : {}),
        ...(record.dose !== null ? { dose: record.dose } : {}),
        ...(record.unit !== null ? { unit: record.unit } : {}),
      },
    });
  }

  private toCycleRecord(entity: HealthCycleEntity) {
    const cycle = entity.schedule;
    return {
      id: entity.id,
      seat: entity.seat,
      kind: cycle.kind,
      name: cycle.name,
      nameKey: cycle.name.toLowerCase(),
      itemId: entity.itemId,
      times: [...cycle.times],
      pattern:
        cycle.pattern === "daily"
          ? ("daily" as const)
          : "every" in cycle.pattern
            ? { every: cycle.pattern.every }
            : { days: [...cycle.pattern.days] },
      startDate: cycle.start,
      endDate: cycle.end,
      windowOn: cycle.window?.on ?? null,
      windowOff: cycle.window?.off ?? null,
      dose: cycle.dose ?? null,
      unit: cycle.unit ?? null,
    };
  }

  private toOccurrenceDomain(record: OccurrenceRow): HealthOccurrenceRecord {
    return {
      id: record.id,
      kind: record.kind,
      cycleName: record.cycleName,
      itemId: record.itemId,
      dueOn: record.dueOn,
      time: record.time,
      amount: record.amount,
      unit: record.unit,
      status: record.status,
    };
  }

  private toLogDomain(record: DoseLogRow): HealthDoseLogRecord {
    return {
      id: record.id,
      itemId: record.itemId,
      mixId: record.mixId,
      cycleName: record.cycleName,
      occurrenceId: record.occurrenceId,
      status: record.status,
      amount: record.amount,
      unit: record.unit,
      loggedAt: record.loggedAt,
      note: record.note,
      correctsLogId: record.correctsLogId,
      voidedAt: record.voidedAt,
    };
  }

  private toLogRecord(
    seat: number,
    kind: DoseLogRow["kind"],
    log: HealthDoseLogRecord,
  ) {
    return {
      id: log.id,
      seat,
      kind,
      itemId: log.itemId,
      mixId: log.mixId,
      cycleName: log.cycleName,
      occurrenceId: log.occurrenceId,
      status: log.status,
      amount: log.amount,
      unit: log.unit,
      loggedAt: log.loggedAt,
      note: log.note,
      correctsLogId: log.correctsLogId,
      voidedAt: log.voidedAt,
    };
  }

  private toHistoryDomain(record: HistoryRow): HealthHistoryEventRecord {
    return {
      id: record.id,
      at: record.at,
      kind: record.kind,
      regimen: record.regimen,
      summary: record.summary,
    };
  }

  private toHistoryRecord(record: HealthHistoryRecord) {
    return {
      id: record.id,
      seat: record.seat,
      regimen: record.regimen,
      kind: record.kind,
      at: record.at,
      summary: record.summary,
      itemId: record.itemId,
    };
  }
}
