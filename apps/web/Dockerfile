FROM node:24.24.0-bookworm-slim AS build
WORKDIR /app
ENV CI=true
RUN npm install -g pnpm@10.34.10

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contract/package.json ./packages/contract/package.json
COPY packages/ui/package.json ./packages/ui/package.json

RUN pnpm install --frozen-lockfile

COPY packages ./packages
COPY apps/web ./apps/web

RUN pnpm exec tsc --noEmit -p apps/web/tsconfig.json && pnpm --filter @house/web exec vite build

FROM caddy:2.9-alpine
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
ENV PORT=8080
EXPOSE 8080
