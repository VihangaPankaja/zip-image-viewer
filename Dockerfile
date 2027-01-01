FROM ghcr.io/voidzero-dev/vite-plus:1.12.0@sha256:3f8cc3c3c4e1ae9f506a369ac9552774e8bb51c32546f35a5dd2d41f6a49be2a AS base
WORKDIR /app
ENV VP_GIT_HOOKS=0
COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version ./
COPY --chown=vp:vp patches ./patches
# Docker uses Debian's FFmpeg. Disable only its bundled download in both installs.
RUN sed -i '/^  - ffmpeg-static$/d; s/^  ffmpeg-static: true$/  ffmpeg-static: false/' pnpm-workspace.yaml

FROM base AS dependencies
RUN vp install --frozen-lockfile
RUN cp "$(vp env which node | head -1)" /tmp/node \
  && test "$(/tmp/node --version)" = "v$(tr -d '\r' < .node-version)"

FROM dependencies AS sources
COPY --chown=vp:vp tsconfig.json vite.config.ts ./
COPY --chown=vp:vp shared ./shared

FROM sources AS client-build
COPY --chown=vp:vp tsconfig.app.json ./
COPY --chown=vp:vp client ./client
RUN vp run build:client

FROM sources AS server-build
COPY --chown=vp:vp tsconfig.server.json ./
COPY --chown=vp:vp server ./server
RUN vp run build:server

FROM dependencies AS server-manifest
COPY --chown=vp:vp tooling/server-manifest.mjs ./
RUN /tmp/node server-manifest.mjs /tmp/server

FROM base AS production-dependencies
COPY --from=server-manifest --chown=vp:vp /tmp/server/ ./
RUN vp install --prod --frozen-lockfile \
  && test ! -e node_modules/ffmpeg-static/ffmpeg \
  && rm -rf node_modules/7zip-bin/linux node_modules/7zip-bin/mac node_modules/7zip-bin/win

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS archive-tool
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates curl xz-utils \
  && case "$(dpkg --print-architecture)" in \
       amd64) archive=x64; checksum=2b539cf067b2ad48e1baa5093dbaa8818b73542d1222a0ffde9dc5f2922ea62e ;; \
       arm64) archive=arm64; checksum=edcc408aacce77da5223728f2eceb5e9f6dc713b8a9df934ad21e2a7f7560627 ;; \
       *) exit 1 ;; \
     esac \
  && curl --fail --location "https://github.com/ip7z/7zip/releases/download/26.06/7z2606-linux-$archive.tar.xz" --output /tmp/7zip.tar.xz \
  && echo "$checksum  /tmp/7zip.tar.xz" | sha256sum --check \
  && mkdir /tmp/7zip \
  && tar -xJf /tmp/7zip.tar.xz -C /tmp/7zip \
  && install -Dm755 /tmp/7zip/7zz /usr/local/bin/7za \
  && install -Dm644 /tmp/7zip/License.txt /usr/local/share/doc/7zip/License.txt

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS runtime
WORKDIR /app
ENV NODE_ENV=production FFMPEG_BIN=/usr/bin/ffmpeg USE_SYSTEM_7ZA=true
# CI changes this cache key daily without invalidating the Node install stages.
ARG APT_REFRESH
RUN apt-get update \
  && apt-get upgrade --yes --no-install-recommends \
  && apt-get install --yes --no-install-recommends \
    tini ca-certificates libstdc++6 libatomic1 ffmpeg zlib1g login.defs passwd libzstd1 \
    openssl libssl3t64 openssl-provider-legacy libc6 libc-bin libdbus-1-3 \
  && for package in login.defs passwd; do \
       dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge '1:4.17.5-0+deb13u1' || exit 1; \
     done \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system app \
  && useradd --system --gid app --home-dir /app app \
  && install -d -o app -g app /app/sessions
COPY --from=archive-tool /usr/local/bin/7za /usr/local/bin/7za
COPY --from=archive-tool /usr/local/share/doc/7zip /usr/local/share/doc/7zip
COPY tooling/7zip.cdx.json /usr/local/share/doc/7zip/7zip.cdx.json
COPY --from=dependencies /tmp/node /usr/local/bin/node
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=production-dependencies /app/package.json ./
COPY --from=server-build /app/build ./build
COPY --from=client-build /app/dist ./dist
ARG IMAGE_VERSION
RUN if [ -n "$IMAGE_VERSION" ]; then \
      node -e 'const pkg = require("./package.json"); pkg.version = process.env.IMAGE_VERSION; require("node:fs").writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n")'; \
    fi
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "build/server/index.js"]
