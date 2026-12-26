import { randomBytes } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { initialSettings, localStore } from "./store";

if (process.env.GOOGLE_CLIENT_ID || process.env.NODE_ENV === "production")
  throw new Error("Demo setup disabled.");
const store = localStore(true);
const hasher = new PasswordHasher();
const first = initialSettings("Avery");
first.cycles.push({
  name: "Morning",
  start: "2026-01-01",
  pattern: "daily",
  times: ["08:00"],
  window: null,
  end: null,
});
const credentials = [first, initialSettings("Robin")].map((data, index) => ({
  email: `demo${index + 1}@example.invalid`,
  password: randomBytes(18).toString("base64url"),
  data,
}));
async function member({ email, password, data }: (typeof credentials)[number]) {
  return { email, hash: await hasher.hash(password), data };
}
try {
  store.initialize([
    await member(credentials[0]),
    await member(credentials[1]),
  ]);
  console.log("Synthetic local accounts only. Save these passwords now:");
  for (const { email, password } of credentials) console.log(email, password);
} finally {
  store.onModuleDestroy();
}
