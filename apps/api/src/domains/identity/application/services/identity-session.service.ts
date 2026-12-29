import { randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { createUlid } from "../../../../shared/ddd/ulid";
import type { Login } from "@house/contract";
import { findHouseholdMember } from "../../domain/contracts/household-roster";
import type { Session } from "../../domain/entities/session.entity";
import { InvalidCredentialsError } from "../../domain/errors/identity.error";
import { CredentialRepositoryPort } from "../../domain/ports/credential-repository.port";
import { PasswordHasherPort } from "../../domain/ports/password-hasher.port";
import { SessionStorePort } from "../../domain/ports/session-store.port";
import { HouseholdAttemptLimiterService } from "./household-attempt-limiter.service";

export const SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class IdentitySessionService {
  constructor(
    @Inject(CredentialRepositoryPort)
    private readonly credentials: CredentialRepositoryPort,
    @Inject(PasswordHasherPort)
    private readonly hasher: PasswordHasherPort,
    @Inject(SessionStorePort)
    private readonly sessions: SessionStorePort,
    @Inject(HouseholdAttemptLimiterService)
    private readonly limiter: HouseholdAttemptLimiterService,
  ) {}

  async authenticate(token: string, now = Date.now()): Promise<Session | null> {
    if (!token) return null;
    const session = await this.sessions.findOne({ where: { token } });
    if (!session || session.expires <= now) return null;
    return session;
  }

  async login(
    existingToken: string,
    input: Login,
  ): Promise<{ token: string; sessionKey: string; maxAge: number }> {
    this.limiter.limitAttempts();
    const member = findHouseholdMember(input.username);
    const credential = member
      ? await this.credentials.findOne({ where: { seat: member.seat } })
      : null;
    const valid = await this.hasher.verify(
      input.password,
      credential?.passwordHash,
    );
    if (!valid || !credential) {
      throw new InvalidCredentialsError();
    }

    if (existingToken) {
      await this.sessions.delete({ where: { token: existingToken } });
    }
    const now = Date.now();
    await this.sessions.delete({ where: { expires: { lte: now } } });

    const token = randomBytes(32).toString("base64url");
    const sessionKey = createUlid();
    await this.sessions.save(token, {
      seat: credential.seat,
      key: sessionKey,
      expires: now + SESSION_LIFETIME_MS,
    });

    return { token, sessionKey, maxAge: SESSION_LIFETIME_MS };
  }

  async logout(existingToken: string): Promise<Record<string, never>> {
    if (existingToken) {
      await this.sessions.delete({ where: { token: existingToken } });
    }
    return {};
  }
}
