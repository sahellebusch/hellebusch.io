import password from "@inquirer/password";
import { PasswordHasher } from "@nestjs/authentication";
import { createStore, household } from "./store";

if (!process.stdin.isTTY || !process.stdout.isTTY)
  throw new Error("Run setup in a private interactive terminal.");
const store = createStore();
const hasher = new PasswordHasher();

async function setPassword(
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
    if (otherHash && (await hasher.verify(secret, otherHash))) {
      console.warn("Use a different password for each person.");
      continue;
    }
    const confirmation = await password({
      message: `Confirm password for ${username}:`,
      toggleMask: false,
    });
    if (confirmation === secret) return hasher.hash(secret);
    console.warn("Passwords do not match. Please enter both again.");
  }
}

try {
  await store.checkDatabase().catch(() => {
    throw new Error(
      "Database is not ready. Run pnpm run db:up && pnpm run db:migrate first.",
    );
  });
  if (await store.ready())
    throw new Error("Household passwords already configured.");
  console.log(
    "Choose separate passwords of 15–256 characters. Input is hidden.",
  );
  const sean = await setPassword(household[0]);
  const kelly = await setPassword(household[1], sean);
  await store.initialize({ sean, kelly });
  console.log("Household ready. Run pnpm run dev to sign in.");
} finally {
  await store.close();
}
