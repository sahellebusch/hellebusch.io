import { createHash, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { Setup } from "@house/contract";
import type { Username } from "../../domain/contracts/household-roster";
import {
  DuplicateHouseholdPasswordError,
  InvalidSetupTokenError,
} from "../../domain/errors/identity.error";
import { CredentialRepositoryPort } from "../../domain/ports/credential-repository.port";
import { PasswordHasherPort } from "../../domain/ports/password-hasher.port";
import { HouseholdAttemptLimiterService } from "./household-attempt-limiter.service";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

@Injectable()
export class HouseholdSetupService {
  constructor(
    @Inject(CredentialRepositoryPort)
    private readonly credentials: CredentialRepositoryPort,
    @Inject(PasswordHasherPort)
    private readonly hasher: PasswordHasherPort,
    @Inject(HouseholdAttemptLimiterService)
    private readonly limiter: HouseholdAttemptLimiterService,
  ) {}

  async isReady(): Promise<boolean> {
    return this.credentials.isReady();
  }

  async setupStatus(): Promise<{ ready: boolean }> {
    return { ready: await this.isReady() };
  }

  async setupHosted(input: Setup): Promise<Record<string, never>> {
    this.limiter.limitAttempts();
    const expected = process.env.SETUP_TOKEN;
    if (
      !expected ||
      !timingSafeEqual(digest(input.setupToken), digest(expected)) ||
      (await this.isReady())
    ) {
      throw new InvalidSetupTokenError();
    }
    if (input.sean === input.kelly) {
      throw new DuplicateHouseholdPasswordError();
    }
    const [sean, kelly] = await Promise.all([
      this.hasher.hash(input.sean),
      this.hasher.hash(input.kelly),
    ]);
    await this.provisionSeats({ sean, kelly });
    return {};
  }

  provisionSeats(hashes: Record<Username, string>): Promise<void> {
    return this.credentials.initializeHousehold(hashes);
  }

  hashPassword(secret: string): Promise<string> {
    return this.hasher.hash(secret);
  }

  matchesHash(secret: string, hash: string): Promise<boolean> {
    return this.hasher.verify(secret, hash);
  }
}
