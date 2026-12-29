import {
  createParamDecorator,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { contract } from "@house/contract";
import type { Request, Response } from "express";
import { isHostedRuntime } from "../../../../db/config";
import type { Session } from "../../domain/entities/session.entity";
import { IdentitySessionService } from "./identity-session.service";

export type AuthenticatedRequest = Request & { member: Session };

export const SESSION_COOKIE_NAME = "household";
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict",
  path: "/api/v1",
  secure: true,
} as const;

export function extractSessionToken(req: Request): string {
  return (
    req.headers.cookie?.match(/(?:^|;\s*)household=([a-zA-Z0-9_-]+)/)?.[1] ?? ""
  );
}

export function allowedOrigins(): string[] {
  const configured = process.env.APP_ORIGIN?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (isHostedRuntime()) return configured ?? [];
  const localDefaults = [
    "http://hellebusch.localhost:1355",
    "https://hellebusch.localhost",
    "http://hellebusch.localhost",
    "http://localhost:5173",
  ];
  const dynamic = process.env.PORTLESS_URL_HELLEBUSCH?.trim();
  return [
    ...new Set([
      ...(configured ?? []),
      ...(dynamic ? [dynamic] : []),
      ...localDefaults,
    ]),
  ];
}

function isPublicPath(path: string): boolean {
  return (
    path === contract.login["~orpc"].route.path ||
    path === contract.setupStatus["~orpc"].route.path ||
    path === contract.setup["~orpc"].route.path
  );
}

export const MemberSession = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Session => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.member;
  },
);

@Injectable()
export class HouseholdAccessGuard implements CanActivate {
  constructor(
    @Inject(IdentitySessionService)
    private readonly sessions: IdentitySessionService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<AuthenticatedRequest>();
    const res = http.getResponse<Response>();
    res.set("Cache-Control", "no-store");

    if (req.method === "GET" && req.path === "/health") return true;

    if (
      !allowedOrigins().includes(req.headers.origin ?? "") ||
      !req.is("application/json")
    ) {
      throw new ForbiddenException();
    }

    if (isPublicPath(req.path)) return true;

    const session = await this.sessions.authenticate(extractSessionToken(req));
    if (!session) {
      throw new UnauthorizedException();
    }

    // A stale tab must never send one member's chat using the other's new cookie.
    if (
      req.path !== contract.me["~orpc"].route.path &&
      req.get("X-Session-Key") !== session.key
    ) {
      throw new UnauthorizedException();
    }

    req.member = session;
    return true;
  }
}
