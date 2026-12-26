# Frontend. Se construye desde la raíz (docker-compose.yml).

# Lo que verifica las pruebas de stark/ en el navegador. wasm-bindgen, en la versión de su Cargo.lock.
FROM rust:1-slim-bookworm AS verifier
RUN rustup target add wasm32-unknown-unknown && cargo install wasm-bindgen-cli --version 0.2.131 --locked
WORKDIR /verifier
COPY stark/verify-wasm .
RUN cargo build --release --locked --target wasm32-unknown-unknown \
    && wasm-bindgen --target web --no-typescript --out-dir /residence target/wasm32-unknown-unknown/release/verify_wasm.wasm

FROM node:24-slim AS builder

WORKDIR /app
RUN npm install -g pnpm@12.3.4

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY web/package.json web/
COPY extension/package.json extension/
COPY packages/core/package.json packages/core/
COPY packages/ui/package.json packages/ui/
COPY vendor vendor
# El token llega del secreto al ejecutar: en la capa solo queda la variable sin sustituir.
RUN printf '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}\n' >/root/.npmrc
RUN --mount=type=secret,id=node_auth_token,env=NODE_AUTH_TOKEN pnpm install --frozen-lockfile --filter web... --filter extension...

COPY packages packages
COPY extension extension
COPY web web
ARG COMUN_PUBLIC_URL
RUN test -n "$COMUN_PUBLIC_URL" && pnpm build:core && pnpm --filter extension build && pnpm --filter web build

FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=6302
# Docker fija HOSTNAME al id del contenedor y la web de Cracoa, que le reenvía /comun, no llegaría.
ENV HOSTNAME=0.0.0.0

COPY --from=builder --chown=node:node /app/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/web/.next/static ./web/.next/static
COPY --from=builder --chown=node:node /app/web/public ./web/public
COPY --from=verifier --chown=node:node /residence ./web/public/public/residence
USER node

EXPOSE 6302
CMD ["node", "web/server.js"]
