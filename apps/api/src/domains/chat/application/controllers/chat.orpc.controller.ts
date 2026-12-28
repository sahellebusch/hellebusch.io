import { Controller, Inject, Res } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import type { Response } from "express";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { HouseholdChatService } from "../services/household-chat.service";
import { PreviewDecisionService } from "../services/preview-decision.service";

@Controller()
export class ChatOrpcController {
  constructor(
    @Inject(HouseholdChatService)
    private readonly chat: HouseholdChatService,
    @Inject(PreviewDecisionService)
    private readonly decisions: PreviewDecisionService,
  ) {}

  @Implement(contract.send)
  send(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.send).handler(({ input }) =>
      this.chat.send(session, input.message, input.history),
    );
  }

  @Implement(contract.decide)
  decide(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.decide).handler(({ input }) =>
      this.decisions.decide(session, input.id, input.confirm),
    );
  }
}
