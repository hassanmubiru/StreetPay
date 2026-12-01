FROM node:22-alpine AS build
WORKDIR /app
RUN npm install -g pnpm@9.15.4

COPY package.json pnpm-workspace.yaml ./
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

RUN pnpm install --frozen-lockfile=false
RUN pnpm --filter @streetpay/shared build
RUN pnpm --filter @streetpay/web run build

FROM nginx:alpine
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

# Nginx config: serve SPA, proxy /api to backend
RUN printf 'server {\n  listen 80;\n  root /usr/share/nginx/html;\n  index index.html;\n  location /api/ { proxy_pass http://api:3000; }\n  location / { try_files $uri $uri/ /index.html; }\n}\n' > /etc/nginx/conf.d/default.conf

EXPOSE 80
