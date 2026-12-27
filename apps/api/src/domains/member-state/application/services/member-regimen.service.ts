import { Inject, Injectable } from "@nestjs/common";
import {
  calculateDilution,
  type DilutionInput,
  type DilutionResult,
  type Today,
} from "@house/contract";
import type { MemberStateAggregate } from "../../domain/aggregates/member-state.aggregate";
import { MemberSeatNotFoundError } from "../../domain/errors/member-state.error";
import { MemberStateRepositoryPort } from "../../domain/ports/member-state-repository.port";
import { HistoryDomainService } from "../../domain/services/history.service";
import {
  type CorrectLogParams,
  type LogDoseParams,
  RegimenDomainService,
  type SkipDoseParams,
} from "../../domain/services/regimen.service";
import { MemberOccurrenceSyncService } from "./member-occurrence-sync.service";

@Injectable()
export class MemberRegimenService {
  constructor(
    @Inject(MemberStateRepositoryPort)
    private readonly repository: MemberStateRepositoryPort,
    @Inject(MemberOccurrenceSyncService)
    private readonly occurrenceSync: MemberOccurrenceSyncService,
    @Inject(RegimenDomainService)
    private readonly regimenDomain: RegimenDomainService,
    @Inject(HistoryDomainService)
    private readonly historyDomain: HistoryDomainService,
  ) {}

  calculateDilution(input: DilutionInput): DilutionResult {
    return calculateDilution(input);
  }

  async listItems(scope: { seat: number }) {
    const aggregate = await this.loadSeat(scope.seat);
    return { items: aggregate.data.items };
  }

  async listMixes(scope: { seat: number }) {
    const aggregate = await this.loadSeat(scope.seat);
    return { items: aggregate.data.mixes };
  }

  async listCycles(scope: { seat: number }) {
    const aggregate = await this.loadSeat(scope.seat);
    return { items: aggregate.data.cycles };
  }

  async getToday(scope: { seat: number }): Promise<Today> {
    const synced = await this.occurrenceSync.syncSeat(scope.seat);
    return this.regimenDomain.buildTodayView(synced.data);
  }

  async listHistory(
    scope: { seat: number },
    input: {
      kind: "peptide";
      itemId?: string;
      from?: string;
      to?: string;
      cursor?: string;
      limit?: number;
    },
  ) {
    const synced = await this.occurrenceSync.syncSeat(scope.seat);
    return this.historyDomain.listPage(synced.data, input);
  }

  async logDose(scope: { seat: number }, input: LogDoseParams): Promise<Today> {
    const synced = await this.occurrenceSync.syncSeat(scope.seat);
    const updated = this.regimenDomain.logDose(synced, input);
    await this.repository.save(updated, synced.revision);
    const reloaded = await this.loadSeat(scope.seat);
    return this.regimenDomain.buildTodayView(reloaded.data);
  }

  async skipDose(
    scope: { seat: number },
    input: SkipDoseParams,
  ): Promise<Today> {
    const synced = await this.occurrenceSync.syncSeat(scope.seat);
    const updated = this.regimenDomain.skipDose(synced, input);
    await this.repository.save(updated, synced.revision);
    const reloaded = await this.loadSeat(scope.seat);
    return this.regimenDomain.buildTodayView(reloaded.data);
  }

  async correctLog(scope: { seat: number }, input: CorrectLogParams) {
    const synced = await this.occurrenceSync.syncSeat(scope.seat);
    const updated = this.regimenDomain.correctLog(synced, input);
    await this.repository.save(updated, synced.revision);
    return this.listHistory(scope, { kind: "peptide" });
  }

  private async loadSeat(seat: number): Promise<MemberStateAggregate> {
    const aggregate = await this.repository.findOne({ where: { seat } });
    if (!aggregate) throw new MemberSeatNotFoundError(seat);
    return aggregate;
  }
}
