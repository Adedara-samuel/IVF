# Overcare IVF — production image (Next.js app + database migrations/seed tooling)
FROM node:24-alpine AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts

FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_DATA_MODE=server
RUN pnpm build

FROM node:24-alpine AS run
WORKDIR /app
RUN corepack enable && addgroup -S app && adduser -S app -G app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
COPY --from=build --chown=app:app /app ./
USER app
EXPOSE 3000
# apply migrations, seed only on an empty database, then serve
CMD ["sh", "-c", "node_modules/.bin/tsx scripts/seed.ts --if-empty && node_modules/.bin/next start -p ${PORT}"]
