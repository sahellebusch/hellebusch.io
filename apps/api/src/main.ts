import { createApp } from "./app";
import { GoogleIdentity } from "./google";
import { localStore } from "./store";

const clientId = process.env.GOOGLE_CLIENT_ID;
const demo =
  !clientId &&
  process.argv.includes("--demo") &&
  process.env.NODE_ENV !== "production";
if (!clientId && !demo)
  throw new Error(
    "Set GOOGLE_CLIENT_ID, or explicitly start the local synthetic demo.",
  );
const app = await createApp(
  localStore(demo),
  clientId ? new GoogleIdentity(clientId) : null,
);
await app.listen(3000, "127.0.0.1");
console.log(
  `Household API ready on loopback (${demo ? "synthetic demo" : "Google sign-in"})`,
);
