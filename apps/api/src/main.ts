import { createApp } from "./app";
import { localStore } from "./store";

const store = localStore();
if (!store.ready) {
  store.onModuleDestroy();
  throw new Error("Run npm run setup to set both household passwords first.");
}
const app = await createApp(store);
await app.listen(3000, "127.0.0.1");
console.log("Household API ready on loopback");
