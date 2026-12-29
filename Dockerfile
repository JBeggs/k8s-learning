# syntax=docker/dockerfile:1

# --- Build stage: run tests (optional in CI; keeps image honest) ---
FROM node:20-alpine AS build
WORKDIR /app
COPY app/package.json ./
COPY app/src ./src
COPY app/test ./test
RUN node --test test/**/*.test.js

# --- Runtime stage ---
FROM node:20-alpine AS runtime
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY app/package.json ./
COPY --from=build /app/src ./src
USER app
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
# Kubernetes uses readiness/liveness probes; this is for plain `docker run`:
# HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "src/server.js"]