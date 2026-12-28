FROM node:26.15.1-bookworm-slim
WORKDIR /app
ENV CI=true
RUN npm install -g pnpm@10.34.10

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contract/package.json ./packages/contract/package.json
COPY packages/ui/package.json ./packages/ui/package.json

RUN pnpm install --frozen-lockfile

COPY packages/contract ./packages/contract
COPY packages/ui ./packages/ui
COPY apps/api ./apps/api

RUN pnpm exec tsc --noEmit

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["pnpm", "start"]
