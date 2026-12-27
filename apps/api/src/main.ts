import { existsSync } from "node:fs";
import { join } from "node:path";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createApp } from "./app";
import { loadLocalEnv } from "./env";
import { migrateDatabase } from "./migrate";
import { connectStore } from "./store";

loadLocalEnv();
const hosted = Boolean(
  process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID,
);
await migrateDatabase();
const store = await connectStore();
if (!hosted && !(await store.ready())) {
  await store.onModuleDestroy();
  throw new Error("Run npm run setup to set both household passwords first.");
}
const app = (await createApp(store)) as NestExpressApplication;
app.set("trust proxy", 1);

if (hosted) {
  const dist = join(process.cwd(), "apps/web/dist");
  if (existsSync(dist)) {
    app.useStaticAssets(dist);
    const server = app.getHttpAdapter().getInstance();
    server.use(
      (
        req: { method?: string; path?: string },
        res: { sendFile: (path: string) => void },
        next: () => void,
      ) => {
        if (
          req.method === "GET" &&
          req.path &&
          !req.path.startsWith("/api/") &&
          req.path !== "/health"
        ) {
          res.sendFile(join(dist, "index.html"));
          return;
        }
        next();
      },
    );
  }
  const port = Number(process.env.PORT) || 3000;
  await app.listen(port, "0.0.0.0");
  console.log("Household app ready");
} else {
  await app.listen(3000, "127.0.0.1");
  console.log("Household API ready on loopback");
}
