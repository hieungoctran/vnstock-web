# Production image for Railway (or any Docker host).
# Node 24 ships node:sqlite without flags.
FROM node:24-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    VNSTOCK_DB=/data/cache.db \
    AUTO_SCAN=1

# Railway sets PORT; default to 3000 elsewhere.
CMD ["sh", "-c", "exec node_modules/.bin/next start -H 0.0.0.0 -p ${PORT:-3000}"]
