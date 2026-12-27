import { Injectable } from "@nestjs/common";
import { HouseholdRateLimitError } from "../../domain/errors/identity.error";

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 5;

@Injectable()
export class HouseholdAttemptLimiterService {
  private attempts: number[] = [];

  limitAttempts(now = Date.now()): void {
    this.attempts = this.attempts.filter(
      (timestamp) => timestamp > now - WINDOW_MS,
    );
    // One household, one service. Also bound concurrent scrypt work.
    if (this.attempts.length >= MAX_ATTEMPTS) {
      throw new HouseholdRateLimitError();
    }
    this.attempts.push(now);
  }
}
