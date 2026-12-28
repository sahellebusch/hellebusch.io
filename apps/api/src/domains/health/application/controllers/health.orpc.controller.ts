import { Controller, Inject, Res } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import type { Response } from "express";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { HealthService } from "../services/health.service";

@Controller()
export class HealthOrpcController {
  constructor(
    @Inject(HealthService)
    private readonly health: HealthService,
  ) {}

  @Implement(contract.saveItem)
  saveItem(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.saveItem).handler(({ input }) =>
      this.health.saveItem(session, input),
    );
  }

  @Implement(contract.saveMix)
  saveMix(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.saveMix).handler(({ input }) =>
      this.health.saveMix(session, input),
    );
  }

  @Implement(contract.saveCycle)
  saveCycle(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.saveCycle).handler(({ input }) =>
      this.health.saveCycle(session, input),
    );
  }

  @Implement(contract.endCycle)
  endCycle(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.endCycle).handler(({ input }) =>
      this.health.endCycle(session, input),
    );
  }

  @Implement(contract.calculateDilution)
  calculateDilution(@MemberSession() _session: Session, @Res() _res: Response) {
    return implement(contract.calculateDilution).handler(({ input }) =>
      this.health.calculateDilution(input),
    );
  }

  @Implement(contract.getToday)
  getToday(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.getToday).handler(({ input }) =>
      this.health.getToday(session.seat, input.kind),
    );
  }

  @Implement(contract.listHistory)
  listHistory(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listHistory).handler(({ input }) =>
      this.health.listHistory(session.seat, input),
    );
  }

  @Implement(contract.listItems)
  listItems(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listItems).handler(({ input }) =>
      this.health.listItems(session.seat, input.kind),
    );
  }

  @Implement(contract.listMixes)
  listMixes(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listMixes).handler(() =>
      this.health.listMixes(session.seat),
    );
  }

  @Implement(contract.listCycles)
  listCycles(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listCycles).handler(({ input }) =>
      this.health.listCycles(session.seat, input.kind),
    );
  }

  @Implement(contract.listLogs)
  listLogs(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listLogs).handler(({ input }) =>
      this.health.listLogs(session.seat, input.kind),
    );
  }

  @Implement(contract.logDose)
  logDose(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.logDose).handler(({ input }) =>
      this.health.logDose(session.seat, input),
    );
  }

  @Implement(contract.skipDose)
  skipDose(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.skipDose).handler(({ input }) =>
      this.health.skipDose(session.seat, input),
    );
  }

  @Implement(contract.correctLog)
  correctLog(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.correctLog).handler(({ input }) =>
      this.health.correctLog(session.seat, input),
    );
  }

  @Implement(contract.listMyStreaks)
  listMyStreaks(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listMyStreaks).handler(() =>
      this.health.listMyStreaks(session.seat),
    );
  }

  @Implement(contract.listHouseholdStreaks)
  listHouseholdStreaks(
    @MemberSession() _session: Session,
    @Res() _res: Response,
  ) {
    return implement(contract.listHouseholdStreaks).handler(({ input }) =>
      this.health.listHouseholdStreaks(input.kind),
    );
  }
}
