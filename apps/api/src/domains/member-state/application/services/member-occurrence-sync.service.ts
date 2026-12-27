import { Inject, Injectable } from "@nestjs/common";
import type { MemberStateAggregate } from "../../domain/aggregates/member-state.aggregate";
import {
  MemberSeatNotFoundError,
  StaleMemberRevisionError,
} from "../../domain/errors/member-state.error";
import { MemberStateRepositoryPort } from "../../domain/ports/member-state-repository.port";
import { RegimenDomainService } from "../../domain/services/regimen.service";

@Injectable()
export class MemberOccurrenceSyncService {
  private readonly syncQueues = new Map<
    number,
    Promise<MemberStateAggregate>
  >();

  constructor(
    @Inject(MemberStateRepositoryPort)
    private readonly repository: MemberStateRepositoryPort,
    @Inject(RegimenDomainService)
    private readonly regimenDomain: RegimenDomainService,
  ) {}

  syncSeat(seat: number): Promise<MemberStateAggregate> {
    const previous = this.syncQueues.get(seat) ?? Promise.resolve(undefined);
    const run = previous.catch(() => undefined).then(() => this.runSync(seat));
    this.syncQueues.set(seat, run);
    return run.finally(() => {
      if (this.syncQueues.get(seat) === run) {
        this.syncQueues.delete(seat);
      }
    });
  }

  private async runSync(seat: number): Promise<MemberStateAggregate> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const aggregate = await this.loadSeat(seat);
      const { changed, nextAggregate } =
        this.regimenDomain.reconcileOccurrences(aggregate);
      if (!changed) return aggregate;

      try {
        await this.repository.save(nextAggregate, aggregate.revision);
        return this.loadSeat(seat);
      } catch (error) {
        if (error instanceof StaleMemberRevisionError && attempt < 2) {
          continue;
        }
        throw error;
      }
    }
    return this.loadSeat(seat);
  }

  private async loadSeat(seat: number): Promise<MemberStateAggregate> {
    const aggregate = await this.repository.findOne({ where: { seat } });
    if (!aggregate) throw new MemberSeatNotFoundError(seat);
    return aggregate;
  }
}
