import { defineConfig } from "drizzle-kit";

export default defineConfig({
  out: "./apps/api/drizzle",
  schema: "./apps/api/src/db/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ||
      "postgres://hellebusch:hellebusch@127.0.0.1:5432/hellebusch",
  },
});
