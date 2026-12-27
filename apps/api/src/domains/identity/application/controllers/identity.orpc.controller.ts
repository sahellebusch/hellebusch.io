import { Controller, Inject, Req, Res } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import type { Request, Response } from "express";
import { contract } from "@house/contract";
import type { Session } from "../../domain/entities/session.entity";
import {
  extractSessionToken,
  MemberSession,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from "../services/household-access.guard";
import { HouseholdSetupService } from "../services/household-setup.service";
import { IdentitySessionService } from "../services/identity-session.service";

@Controller()
export class IdentityOrpcController {
  constructor(
    @Inject(HouseholdSetupService)
    private readonly setupService: HouseholdSetupService,
    @Inject(IdentitySessionService)
    private readonly sessionService: IdentitySessionService,
  ) {}

  @Implement(contract.login)
  login(@Req() req: Request, @Res() res: Response) {
    return implement(contract.login).handler(async ({ input }) => {
      const { token, sessionKey, maxAge } = await this.sessionService.login(
        extractSessionToken(req),
        input,
      );
      res.cookie(SESSION_COOKIE_NAME, token, {
        ...SESSION_COOKIE_OPTIONS,
        maxAge,
      });
      return { sessionKey };
    });
  }

  @Implement(contract.setupStatus)
  setupStatus(@Res() _res: Response) {
    return implement(contract.setupStatus).handler(() =>
      this.setupService.setupStatus(),
    );
  }

  @Implement(contract.setup)
  setup(@Res() _res: Response) {
    return implement(contract.setup).handler(({ input }) =>
      this.setupService.setupHosted(input),
    );
  }

  @Implement(contract.me)
  me(@MemberSession() session: Session, @Res() _res: Response) {
    return implement(contract.me).handler(() => ({
      sessionKey: session.key,
    }));
  }

  @Implement(contract.logout)
  logout(@Req() req: Request, @Res() res: Response) {
    return implement(contract.logout).handler(() => {
      const result = this.sessionService.logout(extractSessionToken(req));
      res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
      return result;
    });
  }
}
