# Stage 1: Builder
FROM node:24-alpine AS builder
WORKDIR /app

# 安装编译工具（better-sqlite3 等原生模块需要）
RUN apk add --no-cache libc6-compat python3 make g++

# 复制依赖文件并安装
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

# 复制源代码
COPY . .

# Disable telemetry during build
ENV NEXT_TELEMETRY_DISABLED=1

# Git does not preserve empty directories. Keep public available for the
# runner-stage COPY even when no static assets are tracked.
# Build workers otherwise race while initializing the fresh builder-only SQLite.
# These flags only apply to this command, never to the standalone runner.
RUN mkdir -p blog game db public && NEXT_BUILD_SINGLE_WORKER=1 BLOG_AUTO_SYNC_ENABLED=0 pnpm build

# Stage 2: Runner
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN apk add --no-cache git chromium nss freetype harfbuzz ca-certificates ttf-freefont

ENV PUPPETEER_EXECUTABLE_PATH="/usr/bin/chromium-browser"

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy necessary files
COPY --from=builder /app/public ./public

# Set permissions for pre-rendered cache
RUN mkdir -p .next blog game db
RUN chown -R nextjs:nodejs .next blog game db

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/migrations ./migrations
USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
