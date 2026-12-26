# Backend. Se construye desde la raíz (docker-compose.yml).

# El generador de pruebas (stark/prover). Tarda minutos, pero solo se repite si cambia. En el mismo Debian que node:24-slim: con
# uno más nuevo no encontraría su libc.
FROM rust:1-slim-bookworm AS prover
RUN apt-get update && apt-get install -y --no-install-recommends g++ make pkg-config libssl-dev
WORKDIR /prover
COPY stark/prover .
RUN cargo build --release --locked

FROM node:24-slim AS builder

WORKDIR /app
RUN npm install -g pnpm@12.3.4

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY web/package.json web/
COPY extension/package.json extension/
COPY packages/core/package.json packages/core/
COPY packages/ui/package.json packages/ui/
COPY vendor vendor
# El token de GitHub Packages llega como secreto de build: no queda en ninguna capa.
# El token llega del secreto al ejecutar: en la capa solo queda la variable sin sustituir.
RUN printf '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}\n' >/root/.npmrc
RUN --mount=type=secret,id=node_auth_token,env=NODE_AUTH_TOKEN pnpm install --frozen-lockfile --filter comun...

COPY tsconfig.json tsconfig.build.json ./
COPY packages/core packages/core
COPY src src
RUN pnpm build:core && pnpm exec tsc -p tsconfig.build.json && cp -r src/infrastructure/db/scripts dist/infrastructure/db/
RUN --mount=type=secret,id=node_auth_token,env=NODE_AUTH_TOKEN pnpm --filter comun deploy --prod /prod

FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder --chown=node:node /prod/node_modules node_modules
COPY --from=builder --chown=node:node /prod/package.json package.json
COPY --from=builder --chown=node:node /app/dist dist
COPY --from=prover /prover/target/release/prover /usr/local/bin/comun-prover
ENV COMUN_PROVER=/usr/local/bin/comun-prover
USER node

EXPOSE 6303
CMD ["node", "dist/index.js"]
