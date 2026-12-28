import { Inject, Injectable } from "@nestjs/common";
import {
  calculateDilution,
  type Cycle,
  type DilutionInput,
  type DilutionResult,
  type DoseLog,
  type HealthOperation,
  type HistoryPage,
  type Input,
  type Item,
  type Mix,
  type Preview,
  type RegimenFacts,
  type RegimenKind,
  type Streak,
  type Today,
} from "@house/contract";
import { createUlid } from "../../../../shared/ddd/ulid";
import { household } from "../../../identity/domain/contracts/household-roster";
import {
  StagePreviewCommand,
  StagePreviewCommandHandler,
} from "../../../previews/application/cqrs/commands/stage-preview.command";
import {
  GetMemberSettingsQuery,
  GetMemberSettingsQueryHandler,
} from "../../../settings/application/cqrs/queries/get-member-settings.query";
import { HealthCycleEntity } from "../../domain/entities/health-cycle.entity";
import { HealthItemEntity } from "../../domain/entities/health-item.entity";
import { HealthMixEntity } from "../../domain/entities/health-mix.entity";
import { StaleHealthRevisionError } from "../../domain/errors/health.error";
import { HealthRepositoryPort } from "../../domain/ports/health-repository.port";
import { CalendarDomainService } from "../../domain/services/calendar.service";
import { DilutionConversionDomainService } from "../../domain/services/dilution-conversion.service";
import {
  HealthConfigurationDomainService,
  type StagedHealthPayload,
} from "../../domain/services/health-configuration.service";
import {
  type CorrectLogParams,
  type LogDoseParams,
  RegimenDomainService,
  type SkipDoseParams,
} from "../../domain/services/regimen.service";
import { StreakDomainService } from "../../domain/services/streak.service";
import {
  toCycleContract,
  toDoseLogContract,
  toHistoryPageContract,
  toItemContract,
  toMixContract,
  toTodayContract,
} from "../mappers/health.mapper";

export interface HealthSessionScope {
  readonly seat: number;
  readonly key: string;
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(HealthRepositoryPort)
    private readonly repository: HealthRepositoryPort,
    @Inject(GetMemberSettingsQueryHandler)
    private readonly getMemberSettings: GetMemberSettingsQueryHandler,
    @Inject(StagePreviewCommandHandler)
    private readonly stagePreview: StagePreviewCommandHandler,
    @Inject(HealthConfigurationDomainService)
    private readonly configuration: HealthConfigurationDomainService,
    @Inject(RegimenDomainService)
    private readonly regimen: RegimenDomainService,
    @Inject(CalendarDomainService)
    private readonly calendar: CalendarDomainService,
    @Inject(StreakDomainService)
    private readonly streaks: StreakDomainService,
    @Inject(DilutionConversionDomainService)
    private readonly dilution: DilutionConversionDomainService,
  ) {}

  calculateDilution(input: DilutionInput): DilutionResult {
    return calculateDilution(input);
  }

  async saveItem(
    scope: HealthSessionScope,
    input: Input<"saveItem">,
  ): Promise<Preview> {
    const items = await this.repository.findManyItems({
      where: { seat: scope.seat },
    });
    const change = this.configuration.previewSaveItem(scope.seat, items, input);
    return this.stageChange(scope, change);
  }

  async saveMix(
    scope: HealthSessionScope,
    input: Input<"saveMix">,
  ): Promise<Preview> {
    const [settings, items] = await Promise.all([
      this.getMemberSettings.execute(
        new GetMemberSettingsQuery({ seat: scope.seat }),
      ),
      this.repository.findManyItems({ where: { seat: scope.seat } }),
    ]);
    const change = this.configuration.previewSaveMix(
      scope.seat,
      items,
      input,
      settings.preferences.timeZone,
    );
    return this.stageChange(scope, change);
  }

  async saveCycle(
    scope: HealthSessionScope,
    input: Input<"saveCycle">,
  ): Promise<Preview> {
    const [settings, items, cycles, mixes, logs] = await Promise.all([
      this.getMemberSettings.execute(
        new GetMemberSettingsQuery({ seat: scope.seat }),
      ),
      this.repository.findManyItems({ where: { seat: scope.seat } }),
      this.repository.findManyCycles({ where: { seat: scope.seat } }),
      this.repository.findManyMixes({ where: { seat: scope.seat } }),
      this.repository.findManyLogs({ where: { seat: scope.seat } }),
    ]);
    const change = this.configuration.previewSaveCycle(
      scope.seat,
      items,
      cycles,
      input,
      settings.preferences,
      {
        mixes,
        logs,
        at: new Date(),
      },
    );
    return this.stageChange(scope, change);
  }

  async endCycle(
    scope: HealthSessionScope,
    input: Input<"endCycle">,
  ): Promise<Preview> {
    const [settings, cycles] = await Promise.all([
      this.getMemberSettings.execute(
        new GetMemberSettingsQuery({ seat: scope.seat }),
      ),
      this.repository.findManyCycles({ where: { seat: scope.seat } }),
    ]);
    const change = this.configuration.previewEndCycle(
      cycles,
      input,
      settings.preferences.clock,
    );
    return this.stageChange(scope, change);
  }

  stageOperation<K extends HealthOperation>(
    scope: HealthSessionScope,
    operation: K,
    input: Input<K>,
  ): Promise<Preview> {
    switch (operation) {
      case "saveItem":
        return this.saveItem(scope, input as Input<"saveItem">);
      case "saveMix":
        return this.saveMix(scope, input as Input<"saveMix">);
      case "saveCycle":
        return this.saveCycle(scope, input as Input<"saveCycle">);
      case "endCycle":
        return this.endCycle(scope, input as Input<"endCycle">);
    }
  }

  async applyStagedPreview(
    seat: number,
    expectedRevision: number,
    rawPayload: unknown,
  ): Promise<void> {
    const payload = rawPayload as StagedHealthPayload;
    const settings = await this.getMemberSettings.execute(
      new GetMemberSettingsQuery({ seat }),
    );
    const today = this.calendar.localDate(settings.preferences.timeZone);
    const stamp = this.calendar.localStamp(settings.preferences.timeZone);

    switch (payload.type) {
      case "saveItem": {
        const entity = HealthItemEntity.create({
          seat,
          revision: expectedRevision,
          item: payload.item,
        });
        await this.repository.saveItem({
          entity,
          isNew: payload.isNew,
          expectedRevision,
          history: {
            id: createUlid(),
            seat,
            regimen: entity.kind,
            kind: "item",
            at: stamp,
            summary: payload.historySummary,
            itemId: entity.id,
          },
        });
        return;
      }
      case "saveMix": {
        const entity = HealthMixEntity.create({
          seat,
          revision: 0,
          mix: payload.mix,
        });
        await this.repository.saveMix({
          entity,
          history: {
            id: createUlid(),
            seat,
            regimen: "peptide",
            kind: "mix",
            at: stamp,
            summary: payload.historySummary,
            itemId: entity.itemId,
          },
        });
        return;
      }
      case "saveCycle": {
        const entity = HealthCycleEntity.create({
          id: payload.id,
          seat,
          itemId: payload.itemId,
          revision: expectedRevision,
          cycle: payload.cycle,
        });
        const newItem = payload.newItem
          ? {
              entity: HealthItemEntity.create({
                seat,
                revision: 0,
                item: payload.newItem.item,
              }),
              history: {
                id: createUlid(),
                seat,
                regimen: payload.newItem.item.kind,
                kind: "item" as const,
                at: stamp,
                summary: payload.newItem.historySummary,
                itemId: payload.newItem.item.id,
              },
            }
          : undefined;
        const newMix = payload.newMix
          ? {
              entity: HealthMixEntity.create({
                seat,
                revision: 0,
                mix: payload.newMix.mix,
              }),
              history: {
                id: createUlid(),
                seat,
                regimen: "peptide" as const,
                kind: "mix" as const,
                at: stamp,
                summary: payload.newMix.historySummary,
                itemId: payload.newMix.mix.itemId,
              },
            }
          : undefined;
        if (payload.mixDependency) {
          const [mixes, logs] = await Promise.all([
            this.repository.findManyMixes({ where: { seat } }),
            this.repository.findManyLogs({ where: { seat } }),
          ]);
          const mix =
            mixes.find((row) => row.id === payload.mixDependency?.mixId) ??
            null;
          if (
            !this.dilution.isMixStillUsableForCycle({
              mix,
              logs,
              vialMg: payload.mixDependency.vialMg,
              diluentMl: payload.mixDependency.diluentMl,
              today,
            })
          ) {
            throw new StaleHealthRevisionError();
          }
        }
        const cycleWrite = {
          entity,
          isNew: payload.isNew,
          expectedRevision,
          history: {
            id: createUlid(),
            seat,
            regimen: entity.kind,
            kind: "cycle" as const,
            at: stamp,
            summary: payload.historySummary,
            itemId: entity.itemId,
          },
          ...(payload.mixDependency
            ? {
                mixDependency: {
                  mixId: payload.mixDependency.mixId,
                  revision: payload.mixDependency.revision,
                },
              }
            : {}),
        };
        if (newItem || newMix) {
          await this.repository.commitConfirmedCycle({
            ...cycleWrite,
            ...(newItem ? { newItem } : {}),
            ...(newMix ? { newMix } : {}),
          });
        } else {
          await this.repository.saveCycle(cycleWrite);
        }
        return;
      }
      case "endCycle": {
        await this.repository.deleteCycle({
          where: { id: payload.cycleId },
          seat,
          expectedRevision,
          history: {
            id: createUlid(),
            seat,
            regimen: payload.kind,
            kind: "cycleOff",
            at: stamp,
            summary: payload.historySummary,
            itemId: payload.itemId,
          },
        });
        return;
      }
    }
  }

  async getToday(seat: number, kind: RegimenKind): Promise<Today> {
    const { today, cycles, items, mixes, logs, occurrences } =
      await this.syncAndLoadSeat(seat);
    return toTodayContract(
      this.regimen.buildTodayView({
        kind,
        date: today,
        cycles,
        items,
        mixes,
        logs,
        occurrences,
      }),
    );
  }

  async getRegimenFacts(
    seat: number,
    kind: RegimenKind,
    section: RegimenFacts["section"],
  ): Promise<RegimenFacts> {
    if (section === "items") {
      const { items } = await this.listItems(seat, kind);
      return {
        kind,
        section,
        items: items.map(({ name, defaultAmount, unit }) => ({
          name,
          defaultAmount,
          unit,
        })),
      };
    }
    if (section === "mixes") {
      if (kind === "supplement") return { kind, section, mixes: [] };
      const [{ items }, mixes] = await Promise.all([
        this.listItems(seat, kind),
        this.listMixes(seat),
      ]);
      const names = new Map(items.map((item) => [item.id, item.name]));
      return {
        kind,
        section,
        mixes: mixes.items.flatMap((mix) => {
          const itemName = names.get(mix.itemId);
          return itemName
            ? [
                {
                  itemName,
                  vialMg: mix.vialMg,
                  diluentMl: mix.diluentMl,
                  mixedAt: mix.mixedAt,
                  beyondUseOn: mix.beyondUseOn,
                  depleted: mix.depletedAt !== null,
                },
              ]
            : [];
        }),
      };
    }
    if (section === "schedules") {
      const { items } = await this.listCycles(seat, kind);
      return {
        kind,
        section,
        schedules: items.map(({ kind: _kind, ...schedule }) => schedule),
      };
    }
    const today = await this.getToday(seat, kind);
    return {
      kind,
      section,
      date: today.date,
      doses: today.doses.map((dose) => ({
        cycleName: dose.occurrence.cycleName,
        time: dose.occurrence.time,
        amount: dose.occurrence.amount,
        unit: dose.occurrence.unit,
        status: dose.occurrence.status,
        itemName: dose.itemName || null,
      })),
    };
  }

  async listItems(seat: number, kind: RegimenKind): Promise<{ items: Item[] }> {
    const entities = await this.repository.findManyItems({
      where: { seat, kind },
    });
    return { items: entities.map(toItemContract) };
  }

  async listMixes(seat: number): Promise<{ items: Mix[] }> {
    const entities = await this.repository.findManyMixes({ where: { seat } });
    return { items: entities.map(toMixContract) };
  }

  async listCycles(
    seat: number,
    kind: RegimenKind,
  ): Promise<{ items: Cycle[] }> {
    const entities = await this.repository.findManyCycles({
      where: { seat, kind },
    });
    return { items: entities.map(toCycleContract) };
  }

  async listLogs(
    seat: number,
    kind: RegimenKind,
  ): Promise<{ items: DoseLog[] }> {
    const records = await this.repository.findManyLogs({
      where: { seat, kind },
    });
    return { items: records.map(toDoseLogContract) };
  }

  async listHistory(
    seat: number,
    filter: {
      kind: RegimenKind;
      itemId?: string;
      from?: string;
      to?: string;
      cursor?: string;
      limit?: number;
    },
  ): Promise<HistoryPage> {
    await this.syncSeat(seat);
    const page = await this.repository.findManyHistory({
      where: {
        seat,
        kind: filter.kind,
        itemId: filter.itemId,
        from: filter.from,
        to: filter.to,
      },
      cursor: filter.cursor,
      limit: filter.limit,
    });
    return toHistoryPageContract(page);
  }

  async logDose(seat: number, input: LogDoseParams): Promise<Today> {
    const state = await this.syncAndLoadSeat(seat);
    const plan = this.regimen.planLogDose({
      seat,
      items: state.items,
      mixes: state.mixes,
      logs: state.logs,
      occurrences: state.occurrences,
      input,
      today: state.today,
      stamp: state.stamp,
    });
    await this.repository.commitDoseLog(seat, plan);
    return this.getToday(seat, plan.kind);
  }

  async skipDose(seat: number, input: SkipDoseParams): Promise<Today> {
    const state = await this.syncAndLoadSeat(seat);
    const plan = this.regimen.planSkipDose({
      seat,
      items: state.items,
      occurrences: state.occurrences,
      input,
      stamp: state.stamp,
    });
    await this.repository.commitSkipDose(seat, plan);
    return this.getToday(seat, plan.kind);
  }

  async correctLog(
    seat: number,
    input: CorrectLogParams,
  ): Promise<HistoryPage> {
    const state = await this.syncAndLoadSeat(seat);
    const plan = this.regimen.planCorrectLog({
      seat,
      items: state.items,
      mixes: state.mixes,
      logs: state.logs,
      occurrences: state.occurrences,
      input,
      stamp: state.stamp,
    });
    await this.repository.commitLogCorrection(seat, plan);
    const page = await this.repository.findManyHistory({
      where: {
        seat,
        kind: plan.kind,
      },
    });
    return toHistoryPageContract(page);
  }

  async listMyStreaks(seat: number): Promise<{ items: Streak[] }> {
    const { today, occurrences } = await this.syncAndLoadSeat(seat);
    const peptide = this.streaks.calculateStreak(
      occurrences.filter((row) => row.kind === "peptide"),
      today,
    );
    const supplement = this.streaks.calculateStreak(
      occurrences.filter((row) => row.kind === "supplement"),
      today,
    );
    return {
      items: [
        {
          track: "health.peptide",
          current: peptide.current,
          longest: peptide.longest,
        },
        {
          track: "health.supplement",
          current: supplement.current,
          longest: supplement.longest,
        },
      ],
    };
  }

  async listHouseholdStreaks(kind: RegimenKind = "peptide") {
    const items = await Promise.all(
      household.map(async ({ seat }) => {
        const { displayName, today, occurrences } =
          await this.syncAndLoadSeat(seat);
        const streak = this.streaks.calculateStreak(
          occurrences.filter((row) => row.kind === kind),
          today,
        );
        return {
          displayName,
          current: streak.current,
          longest: streak.longest,
        };
      }),
    );
    return { items };
  }

  private stageChange(
    scope: HealthSessionScope,
    change: ReturnType<HealthConfigurationDomainService["previewSaveItem"]>,
  ): Preview {
    return this.stagePreview.execute(
      new StagePreviewCommand({
        seat: scope.seat,
        sessionKey: scope.key,
        domain: "health",
        action: change.action,
        payload: change.payload,
        expectedRevision: change.expectedRevision,
        title: change.title,
        changes: change.changes,
      }),
    );
  }

  private async syncSeat(seat: number): Promise<{
    displayName: string;
    timeZone: string;
    today: string;
    stamp: string;
  }> {
    const settings = await this.getMemberSettings.execute(
      new GetMemberSettingsQuery({ seat }),
    );
    const { timeZone, displayName } = settings.preferences;
    const today = this.calendar.localDate(timeZone);
    const stamp = this.calendar.localStamp(timeZone);
    const [cycles, items, existingOccurrences] = await Promise.all([
      this.repository.findManyCycles({ where: { seat } }),
      this.repository.findManyItems({ where: { seat } }),
      this.repository.findManyOccurrences({ where: { seat } }),
    ]);
    const plan = this.regimen.planReconciliation({
      cycles,
      items,
      existingOccurrences,
      today,
      stamp,
    });
    await this.repository.applyReconciliation(seat, plan);
    return { displayName, timeZone, today, stamp };
  }

  private async syncAndLoadSeat(seat: number) {
    const meta = await this.syncSeat(seat);
    const [cycles, items, mixes, logs, occurrences] = await Promise.all([
      this.repository.findManyCycles({ where: { seat } }),
      this.repository.findManyItems({ where: { seat } }),
      this.repository.findManyMixes({ where: { seat } }),
      this.repository.findManyLogs({ where: { seat } }),
      this.repository.findManyOccurrences({ where: { seat } }),
    ]);
    return {
      ...meta,
      cycles,
      items,
      mixes,
      logs,
      occurrences,
    };
  }
}
