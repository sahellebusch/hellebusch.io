import { Inject, Injectable } from "@nestjs/common";
import type { ChoreBoard } from "@house/contract";
import { Query } from "../../../../../shared/ddd/cqrs";
import type { Session } from "../../../../identity/domain/entities/session.entity";
import { ChoresService } from "../../services/chores.service";

export class GetChoreBoardQuery extends Query<ChoreBoard> {
  readonly session: Session;

  constructor(props: { session: Session }) {
    super();
    this.session = props.session;
  }
}

@Injectable()
export class GetChoreBoardQueryHandler {
  constructor(
    @Inject(ChoresService)
    private readonly chores: ChoresService,
  ) {}

  execute(query: GetChoreBoardQuery): Promise<ChoreBoard> {
    return this.chores.getBoard(query.session);
  }
}
