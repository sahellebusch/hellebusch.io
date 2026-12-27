import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { DatabaseConnection } from "../../db/index";
import { DrizzleDatabase } from "../../modules/database/database.module";
import { IdentityOrpcController } from "./application/controllers/identity.orpc.controller";
import { HouseholdAccessGuard } from "./application/services/household-access.guard";
import { HouseholdAttemptLimiterService } from "./application/services/household-attempt-limiter.service";
import { HouseholdSetupService } from "./application/services/household-setup.service";
import { IdentitySessionService } from "./application/services/identity-session.service";
import { CredentialRepositoryPort } from "./domain/ports/credential-repository.port";
import { PasswordHasherPort } from "./domain/ports/password-hasher.port";
import { SessionStorePort } from "./domain/ports/session-store.port";
import { DrizzleCredentialAdapter } from "./infra/adapters/drizzle-credential.adapter";
import { InMemorySessionStoreAdapter } from "./infra/adapters/in-memory-session-store.adapter";
import { ScryptPasswordHasherAdapter } from "./infra/adapters/scrypt-password-hasher.adapter";

export function createHouseholdSetupService(
  connection: DatabaseConnection,
): HouseholdSetupService {
  const credentials = new DrizzleCredentialAdapter(
    new DrizzleDatabase(connection.db),
  );
  const hasher = new ScryptPasswordHasherAdapter();
  const limiter = new HouseholdAttemptLimiterService();
  return new HouseholdSetupService(credentials, hasher, limiter);
}

@Module({
  controllers: [IdentityOrpcController],
  providers: [
    {
      provide: CredentialRepositoryPort,
      useClass: DrizzleCredentialAdapter,
    },
    {
      provide: PasswordHasherPort,
      useClass: ScryptPasswordHasherAdapter,
    },
    {
      provide: SessionStorePort,
      useClass: InMemorySessionStoreAdapter,
    },
    HouseholdAttemptLimiterService,
    HouseholdSetupService,
    IdentitySessionService,
    HouseholdAccessGuard,
    {
      provide: APP_GUARD,
      useExisting: HouseholdAccessGuard,
    },
  ],
  exports: [HouseholdSetupService],
})
export class IdentityModule {}
