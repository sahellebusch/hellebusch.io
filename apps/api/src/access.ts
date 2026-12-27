import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { ORPCError } from "@orpc/nest";
import {
  contract,
  type Settings,
  type Login,
  type Setup,
} from "@house/contract";
import type { Request, Response } from "express";
import { isHostedRuntime } from "./db/config";
import { HouseholdAlreadyConfiguredError, Store } from "./store";

export interface Session {
  key: string;
  seat: number;
  expires: number;
  pending?: { id: string; expires: number; revision: number; data: Settings };
}
export type Authenticated = Request & { member: Session };
const cookieName = "household";
const lifetime = 24 * 60 * 60 * 1000;
const cookie = {
  httpOnly: true,
  sameSite: "strict",
  path: "/api/v1",
  secure: true,
} as const;
const tokenOf = (req: Request) =>
  req.headers.cookie?.match(/(?:^|;\s*)household=([a-zA-Z0-9_-]+)/)?.[1] ?? "";

export function allowedOrigins() {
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

function publicPath(path: string) {
  return (
    path === contract.login["~orpc"].route.path ||
    path === contract.setupStatus["~orpc"].route.path ||
    path === contract.setup["~orpc"].route.path
  );
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

@Injectable()
export class Access implements CanActivate {
  private sessions = new Map<string, Session>();
  private hasher = new PasswordHasher();
  private attempts: number[] = [];
  constructor(@Inject(Store) private store: Store) {}

  canActivate(ctx: ExecutionContext) {
    const http = ctx.switchToHttp();
    const req = http.getRequest<Authenticated>();
    const res = http.getResponse<Response>();
    res.set("Cache-Control", "no-store");
    if (req.method === "GET" && req.path === "/health") return true;
    if (
      !allowedOrigins().includes(req.headers.origin ?? "") ||
      !req.is("application/json")
    )
      throw new ForbiddenException();
    if (publicPath(req.path)) return true;
    const session = this.sessions.get(tokenOf(req));
    if (!session || session.expires <= Date.now())
      throw new UnauthorizedException();
    // A stale tab must never send one member's chat using the other's new cookie.
    if (
      req.path !== contract.me["~orpc"].route.path &&
      req.get("X-Session-Key") !== session.key
    )
      throw new UnauthorizedException();
    req.member = session;
    return true;
  }

  async setupStatus() {
    return { ready: await this.store.ready() };
  }

  async setup(input: Setup) {
    this.limitAttempts();
    const expected = process.env.SETUP_TOKEN;
    if (
      !expected ||
      !timingSafeEqual(digest(input.setupToken), digest(expected)) ||
      (await this.store.ready())
    )
      throw new ORPCError("UNAUTHORIZED");
    if (input.sean === input.kelly)
      throw new ORPCError("BAD_REQUEST", {
        message: "Use a different password for each person.",
      });
    const [sean, kelly] = await Promise.all([
      this.hasher.hash(input.sean),
      this.hasher.hash(input.kelly),
    ]);
    try {
      await this.store.initialize({ sean, kelly });
    } catch (error) {
      if (error instanceof HouseholdAlreadyConfiguredError)
        throw new ORPCError("UNAUTHORIZED");
      throw error;
    }
    return {};
  }

  async login(req: Request, res: Response, input: Login) {
    this.limitAttempts();
    const member = await this.store.credentials(input.username);
    const valid = await this.hasher.verify(input.password, member?.hash);
    if (!valid || !member) throw new ORPCError("UNAUTHORIZED");
    this.sessions.delete(tokenOf(req));
    const now = Date.now();
    for (const [token, s] of this.sessions)
      if (s.expires <= now) this.sessions.delete(token);
    const token = randomBytes(32).toString("base64url");
    const sessionKey = randomUUID();
    this.sessions.set(token, {
      seat: member.seat,
      key: sessionKey,
      expires: now + lifetime,
    });
    res.cookie(cookieName, token, { ...cookie, maxAge: lifetime });
    return { sessionKey };
  }

  logout(req: Request, res: Response) {
    this.sessions.delete(tokenOf(req));
    res.clearCookie(cookieName, cookie);
    return {};
  }

  private limitAttempts() {
    const now = Date.now();
    this.attempts = this.attempts.filter((t) => t > now - 60_000);
    // One household, one service. Also bound concurrent scrypt work.
    if (this.attempts.length >= 5) throw new ORPCError("TOO_MANY_REQUESTS");
    this.attempts.push(now);
  }
}
