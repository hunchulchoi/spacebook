FROM node:26.12.1-alpine AS deps
WORKDIR /app
# playwright is a devDep for scripts/screenshot-*.ts — no browsers needed in image
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26.12.1-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:26.12.1-alpine AS run
RUN apk add --no-cache libc6-compat
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/next.config.ts ./next.config.ts
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/tsconfig.json ./tsconfig.json
COPY --from=build --chown=node:node /app/fixtures ./fixtures
USER node
EXPOSE 3000
# drizzle-kit migrate는 DB readiness 대비 최대 10회 재시도 (3s 간격) 후 next start
CMD ["sh", "-c", "i=0; until ./node_modules/.bin/drizzle-kit migrate; do i=$((i+1)); if [ \"$i\" -ge 10 ]; then echo 'drizzle-kit migrate failed after 10 attempts'; exit 1; fi; echo \"migrate attempt $i failed, retrying in 3s\"; sleep 3; done; exec ./node_modules/.bin/next start"]
