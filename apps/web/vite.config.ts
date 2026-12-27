import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  const upstream =
    process.env.PORTLESS_URL_API_HELLEBUSCH ||
    env.API_UPSTREAM ||
    "http://api.hellebusch.localhost:1355";
  const port = Number(process.env.PORT || env.PORT) || 5173;
  const host = process.env.HOST || "127.0.0.1";
  return {
    plugins: [react(), tailwind()],
    server: {
      host,
      port,
      strictPort: true,
      allowedHosts: [".localhost"],
      proxy: {
        "/api/v1/": {
          target: upstream,
          changeOrigin: true,
        },
      },
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/.household/**",
          "**/apps/api/**",
        ],
      },
    },
  };
});
