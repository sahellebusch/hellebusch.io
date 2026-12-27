import { Controller, Inject, Res } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import type { Response } from "express";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { MemberRegimenService } from "../services/member-regimen.service";
import { MemberSettingsService } from "../services/member-settings.service";

@Controller()
export class MemberStateOrpcController {
  constructor(
    @Inject(MemberSettingsService)
    private readonly settings: MemberSettingsService,
    @Inject(MemberRegimenService)
    private readonly regimen: MemberRegimenService,
  ) {}

  @Implement(contract.getSettings)
  getSettings(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.getSettings).handler(() =>
      this.settings.getSettings(session),
    );
  }

  @Implement(contract.saveCycle)
  saveCycle(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.saveCycle).handler(({ input }) =>
      this.settings.saveCycle(session, input),
    );
  }

  @Implement(contract.endCycle)
  endCycle(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.endCycle).handler(({ input }) =>
      this.settings.endCycle(session, input),
    );
  }

  @Implement(contract.updatePreferences)
  updatePreferences(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.updatePreferences).handler(({ input }) =>
      this.settings.updatePreferences(session, input),
    );
  }

  @Implement(contract.updateReminders)
  updateReminders(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.updateReminders).handler(({ input }) =>
      this.settings.updateReminders(session, input),
    );
  }

  @Implement(contract.saveItem)
  saveItem(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.saveItem).handler(({ input }) =>
      this.settings.saveItem(session, input),
    );
  }

  @Implement(contract.saveMix)
  saveMix(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.saveMix).handler(({ input }) =>
      this.settings.saveMix(session, input),
    );
  }

  @Implement(contract.decide)
  decide(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.decide).handler(({ input }) =>
      this.settings.decide(session, input.id, input.confirm),
    );
  }

  @Implement(contract.calculateDilution)
  calculateDilution(@MemberSession() _session: Session, @Res() _res: Response) {
    return implement(contract.calculateDilution).handler(({ input }) =>
      this.regimen.calculateDilution(input),
    );
  }

  @Implement(contract.getToday)
  getToday(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.getToday).handler(() =>
      this.regimen.getToday(session),
    );
  }

  @Implement(contract.listHistory)
  listHistory(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listHistory).handler(({ input }) =>
      this.regimen.listHistory(session, input),
    );
  }

  @Implement(contract.listItems)
  listItems(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listItems).handler(() =>
      this.regimen.listItems(session),
    );
  }

  @Implement(contract.listMixes)
  listMixes(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listMixes).handler(() =>
      this.regimen.listMixes(session),
    );
  }

  @Implement(contract.listCycles)
  listCycles(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listCycles).handler(() =>
      this.regimen.listCycles(session),
    );
  }

  @Implement(contract.logDose)
  logDose(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.logDose).handler(({ input }) =>
      this.regimen.logDose(session, input),
    );
  }

  @Implement(contract.skipDose)
  skipDose(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.skipDose).handler(({ input }) =>
      this.regimen.skipDose(session, input),
    );
  }

  @Implement(contract.correctLog)
  correctLog(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.correctLog).handler(({ input }) =>
      this.regimen.correctLog(session, input),
    );
  }
}
