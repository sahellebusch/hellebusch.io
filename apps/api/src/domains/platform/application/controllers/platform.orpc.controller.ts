import { Controller, Inject, Res } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import type { Response } from "express";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { HouseholdStreaksService } from "../services/household-streaks.service";

@Controller()
export class PlatformOrpcController {
  constructor(
    @Inject(HouseholdStreaksService)
    private readonly streaks: HouseholdStreaksService,
  ) {}

  @Implement(contract.listMyStreaks)
  listMyStreaks(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.listMyStreaks).handler(() =>
      this.streaks.listMyStreaks(session),
    );
  }

  @Implement(contract.listHouseholdStreaks)
  listHouseholdStreaks(
    @MemberSession() session: Session,
    @Res() _res: Response,
  ) {
    return implement(contract.listHouseholdStreaks).handler(() =>
      this.streaks.listHouseholdStreaks(session),
    );
  }
}
