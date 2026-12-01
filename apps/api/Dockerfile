FROM node:22-alpine AS build
WORKDIR /app
RUN npm install -g pnpm@9.15.4

# Copy workspace files
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY packages/blockchain ./packages/blockchain
COPY apps/api ./apps/api

# Install and build
RUN pnpm install --frozen-lockfile=false
RUN pnpm --filter @streetpay/shared build
RUN pnpm --filter @streetpay/blockchain build
RUN pnpm --filter @streetpay/api run build

FROM node:22-alpine
WORKDIR /app

COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/blockchain/dist ./packages/blockchain/dist
COPY --from=build /app/packages/blockchain/package.json ./packages/blockchain/package.json
COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/apps/api/migrations ./migrations
COPY --from=build /app/apps/api/node_modules ./node_modules

RUN mkdir -p uploads

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000
CMD ["node", "dist/main.js"]
