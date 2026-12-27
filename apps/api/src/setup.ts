import password from "@inquirer/password";
import { createDatabase } from "./db/index";
import { household } from "./domains/identity/domain/contracts/household-roster";
import { createHouseholdSetupService } from "./domains/identity/identity.module";

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  throw new Error("Run setup in a private interactive terminal.");
}

const connection = createDatabase();
const setupService = createHouseholdSetupService(connection);

async function promptMemberPassword(
  { name, username }: (typeof household)[number],
  otherHash?: string,
) {
  for (;;) {
    const secret = await password({
      message: `Password for ${name} (${username}):`,
      toggleMask: false,
    });
    if (secret.trim().length < 15 || secret.length > 256) {
      console.warn("Use 15–256 characters.");
      continue;
    }
    if (otherHash && (await setupService.matchesHash(secret, otherHash))) {
      console.warn("Use a different password for each person.");
      continue;
    }
    const confirmation = await password({
      message: `Confirm password for ${username}:`,
      toggleMask: false,
    });
    if (confirmation === secret) {
      return setupService.hashPassword(secret);
    }
    console.warn("Passwords do not match. Please enter both again.");
  }
}

try {
  await connection.checkDatabase().catch(() => {
    throw new Error(
      "Database is not ready. Run pnpm run db:up && pnpm run db:migrate first.",
    );
  });
  if (await setupService.isReady()) {
    throw new Error("Household passwords already configured.");
  }
  console.log(
    "Choose separate passwords of 15–256 characters. Input is hidden.",
  );
  const sean = await promptMemberPassword(household[0]);
  const kelly = await promptMemberPassword(household[1], sean);
  await setupService.provisionSeats({ sean, kelly });
  console.log("Household ready. Run pnpm run dev to sign in.");
} finally {
  await connection.close();
}
