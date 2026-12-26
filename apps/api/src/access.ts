import { randomBytes, randomUUID } from "node:crypto";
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
import { contract, type Settings, type Login } from "@house/contract";
import { GoogleIdentity } from "./google";
import type { Request, Response } from "express";
import { Store } from "./store";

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

@Injectable()
export class Access implements CanActivate {
  private sessions = new Map<string, Session>();
  private challenges = new Map<string, { expires: number; nonce: string }>();
  private hasher = new PasswordHasher();
  private attempts: number[] = [];
  constructor(
    @Inject(Store) private store: Store,
    @Inject(GoogleIdentity) private google: GoogleIdentity | null,
  ) {}

  canActivate(ctx: ExecutionContext) {
    const http = ctx.switchToHttp();
    const req = http.getRequest<Authenticated>();
    http.getResponse<Response>().set("Cache-Control", "no-store");
    if (
      req.headers.origin !== "http://localhost:5173" ||
      !req.is("application/json")
    )
      throw new ForbiddenException();
    if (
      req.path === contract.login["~orpc"].route.path ||
      req.path === contract.challenge["~orpc"].route.path
    )
      return true;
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

  challenge(res: Response) {
    if (!this.google) return { demo: true } as const;
    const id = randomUUID(),
      nonce = randomUUID();
    for (const [key, value] of this.challenges)
      if (value.expires <= Date.now()) this.challenges.delete(key);
    this.challenges.set(id, { nonce, expires: Date.now() + 300_000 });
    res.cookie("challenge", id, { ...cookie, maxAge: 300_000 });
    return { demo: false, clientId: this.google.clientId, nonce } as const;
  }

  private async authenticate(req: Request, input: Login) {
    if (this.google) {
      const id =
        req.headers.cookie?.match(/(?:^|;\s*)challenge=([\da-f-]+)/)?.[1] ?? "";
      const pending = this.challenges.get(id);
      this.challenges.delete(id);
      if (!pending || pending.expires <= Date.now() || !("credential" in input))
        throw new ORPCError("UNAUTHORIZED");
      return this.google.authenticate(
        input.credential,
        pending.nonce,
        this.store,
      );
    }
    if (!("email" in input)) throw new ORPCError("UNAUTHORIZED");
    const member = this.store.credentials(input.email);
    const valid = await this.hasher.verify(input.password, member?.hash);
    if (!valid || !member) throw new ORPCError("UNAUTHORIZED");
    return member.seat;
  }

  async login(req: Request, res: Response, input: Login) {
    const now = Date.now();
    this.attempts = this.attempts.filter((t) => t > now - 60_000);
    // One household, one loopback-only service. Also bound concurrent scrypt work.
    if (this.attempts.length >= 5) throw new ORPCError("TOO_MANY_REQUESTS");
    this.attempts.push(now);
    const seat = await this.authenticate(req, input);
    this.sessions.delete(tokenOf(req));
    for (const [token, s] of this.sessions)
      if (s.expires <= now) this.sessions.delete(token);
    const token = randomBytes(32).toString("base64url");
    const sessionKey = randomUUID();
    this.sessions.set(token, {
      seat,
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
}
