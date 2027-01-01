import {
  defineRailway,
  github,
  postgres,
  preserve,
  project,
  service,
  volume,
} from "railway/iac";

const repo = github("sahellebusch/hellebusch.io", { branch: "main" });

export default defineRailway(() => {
  const db = postgres("postgres", {
    volume: { backupSchedules: ["DAILY", "WEEKLY"] },
  });

  // Keep the existing volume so apply does not delete leftover /data from the
  // earlier single-service deploy. The current app stores state in Postgres.
  const leftoverData = volume("web-volume", {
    region: "ams",
    sizeMB: 500,
  });

  const api = service("api", {
    source: repo,
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/api/Dockerfile",
      watchPatterns: [
        "apps/api/**",
        "packages/contract/**",
        "package.json",
        "pnpm-lock.yaml",
        "pnpm-workspace.yaml",
        "tsconfig.json",
      ],
    },
    start: "pnpm start",
    preDeploy: "pnpm run db:migrate",
    healthcheck: "/health",
    healthcheckTimeout: 60,
    replicas: 1,
    deploy: {
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 5,
    },
    env: {
      NODE_ENV: "production",
      PORT: "3000",
      DATABASE_URL: db.env.DATABASE_URL,
      APP_ORIGIN:
        "https://hellebusch.io,https://www.hellebusch.io,https://web-production-0ebe66d3.up.railway.app",
      SETUP_TOKEN: preserve(),
      XAI_API_KEY: preserve(),
      VAPID_PUBLIC_KEY: preserve(),
      VAPID_PRIVATE_KEY: preserve(),
      VAPID_SUBJECT: preserve(),
    },
  });

  const web = service("web", {
    source: repo,
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/web/Dockerfile",
      watchPatterns: [
        "apps/web/**",
        "packages/**",
        "package.json",
        "pnpm-lock.yaml",
        "pnpm-workspace.yaml",
        "tsconfig.json",
      ],
    },
    healthcheck: "/healthz",
    healthcheckTimeout: 30,
    deploy: {
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 5,
    },
    volumeMounts: {
      "/data": leftoverData,
    },
    env: {
      API_UPSTREAM: `http://${api.env.RAILWAY_PRIVATE_DOMAIN}:3000`,
    },
  });

  return project("Hellebusch.io", {
    resources: [db, api, web, leftoverData],
  });
});
