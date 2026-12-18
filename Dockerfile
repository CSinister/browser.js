# syntax=docker/dockerfile:1
FROM node:24-bookworm AS build

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential ca-certificates curl git pkg-config libssl-dev \
    && rm -rf /var/lib/apt/lists/*

# Debian Bookworm's packaged Binaryen is too old for the wasm-opt flags
# used by this project's Scramjet WebAssembly build. Install a pinned
# upstream release and verify its checksum before using it.
ARG BINARYEN_VERSION=133
RUN curl -fsSL \
      "https://github.com/WebAssembly/binaryen/releases/download/version_${BINARYEN_VERSION}/binaryen-version_${BINARYEN_VERSION}-x86_64-linux.tar.gz" \
      -o /tmp/binaryen.tar.gz \
    && echo "2dc9c7813f5375db93d96ead4b78222fcc3e2677bbb832297af4797782a37489  /tmp/binaryen.tar.gz" | sha256sum -c - \
    && tar -xzf /tmp/binaryen.tar.gz -C /opt \
    && rm /tmp/binaryen.tar.gz
ENV PATH="/opt/binaryen-version_133/bin:${PATH}"

RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
ENV PATH="/root/.cargo/bin:${PATH}"
RUN rustup toolchain install nightly --profile minimal --component rust-src --target wasm32-unknown-unknown \
    && cargo install wasm-bindgen-cli --version 0.2.105 --locked \
    && cargo install --git https://github.com/r58playz/wasm-snip

WORKDIR /app
COPY . .
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
RUN pnpm install --frozen-lockfile
ENV CI=1
ENV RELEASE=1
ENV VITE_ISOLATION_ORIGIN=none
ENV VITE_PUTER_BRANDING=false
ENV VITE_WISP_URL=
RUN pnpm cv build chrome --yes

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/chrome/dist ./dist
COPY --from=build /app/server.mjs ./server.mjs
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
ENV PORT=10000
EXPOSE 10000
CMD ["node", "server.mjs"]
