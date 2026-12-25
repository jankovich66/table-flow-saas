FROM node:22-slim AS base
WORKDIR /app
# Prisma migracije zahtevaju OpenSSL, a TLS veza sa bazom sertifikate.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npx nest build

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM base AS production
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/
COPY prisma/migrations ./prisma/migrations
USER node
EXPOSE 3000
# Ako migracija ne uspe, server se ne pokreće. `exec` prosleđuje signal za gašenje.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/main"]
