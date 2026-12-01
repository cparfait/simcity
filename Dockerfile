# syntax=docker/dockerfile:1

##########
# 1. Base : Node 22 LTS sur Alpine + pnpm via corepack
##########
FROM node:22-alpine AS base
# openssl est requis par Prisma sur Alpine. `apk upgrade` : l'image node:22-alpine n'est
# republiée que de temps en temps ; sans lui, une reconstruction demandée après une alerte
# (Cyberwatch) garderait les paquets de base vulnérables. Voir README, « Correctifs ».
RUN apk upgrade --no-cache && apk add --no-cache openssl
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

##########
# 2. Dépendances (cache séparé du code). pnpm-workspace.yaml porte les réglages
#    pnpm 11 (allowBuilds, overrides) : sans lui, --frozen-lockfile échoue.
##########
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# --ignore-scripts : `prisma generate` (postinstall) a besoin du schéma, copié plus loin.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

##########
# 3. Builder : client Prisma + build Next.js (standalone)
##########
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm prisma generate
RUN pnpm build

##########
# 4. Runner : image finale minimale, non-root
##########
FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# poppler-utils : pdftotext, pour l'analyse des factures PDF de l'opérateur.
# postgresql18-client : pg_dump de la sauvegarde planifiée. Même version majeure
# que le service db : un pg_dump plus ancien que le serveur refuse d'exporter.
RUN apk add --no-cache poppler-utils postgresql18-client tzdata
ENV TZ=Europe/Paris

# UID/GID 10001 (et non 1001, souvent attribué à un compte humain de l'hôte) :
# mêmes raisons que sentinelle-next.
RUN addgroup --system --gid 10001 nodejs \
    && adduser --system --uid 10001 --ingroup nodejs nextjs \
    && mkdir -p /data/uploads /backups \
    && chown nextjs:nodejs /data/uploads /backups

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Prisma : schéma, migrations, config et CLI pour `migrate deploy` au démarrage
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/node_modules/.pnpm ./node_modules/.pnpm
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/.bin/prisma ./node_modules/.bin/prisma

COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV UPLOAD_DIR=/data/uploads
ENV BACKUP_DIR=/backups

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "server.js"]
