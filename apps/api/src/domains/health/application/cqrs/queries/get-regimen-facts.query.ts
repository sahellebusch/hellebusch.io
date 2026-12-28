import { Inject, Injectable } from "@nestjs/common";
import type { RegimenFacts, RegimenKind } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import { HealthService } from "../../services/health.service";

export class GetRegimenFactsQuery extends Query<RegimenFacts> {
  readonly seat: number;
  readonly kind: RegimenKind;
  readonly section: RegimenFacts["section"];

  constructor({
    seat,
    kind,
    section,
  }: {
    seat: number;
    kind: RegimenKind;
    section: RegimenFacts["section"];
  }) {
    super();
    this.seat = seat;
    this.kind = kind;
    this.section = section;
  }
}

@Injectable()
export class GetRegimenFactsQueryHandler {
  constructor(
    @Inject(HealthService)
    private readonly health: HealthService,
  ) {}

  execute(query: GetRegimenFactsQuery): Promise<RegimenFacts> {
    return this.health.getRegimenFacts(query.seat, query.kind, query.section);
  }
}
