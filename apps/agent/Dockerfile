FROM node:22-alpine AS build
WORKDIR /app
RUN npm install -g pnpm@9.15.4

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/agent ./apps/agent

RUN pnpm install --frozen-lockfile=false
RUN pnpm --filter @streetpay/shared build
RUN pnpm --filter @streetpay/agent run build

FROM node:22-alpine
WORKDIR /app

COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/apps/agent/dist ./dist
COPY --from=build /app/apps/agent/node_modules ./node_modules

ENV NODE_ENV=production
CMD ["node", "dist/main.js"]
