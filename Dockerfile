# Base image for the runtime stage: reverie-ocr-base provides Node 22 (slim) +
# Python + PaddleOCR + the CUDA/cuDNN stack. Built separately and rarely (see
# Dockerfile.ocr-base + scripts/deploy.sh) so code deploys never re-download CUDA.
# Declared here (global scope) so it can be used in the runtime `FROM` below.
# Override with --build-arg OCR_BASE=<image:tag>; defaults to :latest.
ARG OCR_BASE=reverie-ocr-base:latest

# ─── Stage 1: Builder ───────────────────────────────────────────────────────
# Compiles TypeScript, builds shared lib, backend dist, and web SPA.
# Debian (glibc) base so native modules (bcrypt, sharp) built here are ABI-compatible
# with the node:22-slim runtime, letting us copy node_modules across stages.
FROM node:22 AS builder
WORKDIR /app

# Yarn Berry is pinned in .yarn/releases and invoked directly via node, so the build
# never depends on corepack (its bundled signing keys are unreliable in some envs).

# Copy Yarn config + manifests first for dependency-layer caching.
# Workspaces are declared in the root package.json (yarn workspaces).
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/ ./.yarn/
COPY apps/backend/package.json ./apps/backend/
COPY apps/web/package.json ./apps/web/
COPY libs/shared/package.json ./libs/shared/

RUN node .yarn/releases/yarn-4.17.1.cjs install --immutable

# Copy all source
COPY . .

# 1. Build shared, backend, and web (nx respects the dependency graph)
ARG VITE_API_URL=https://api.reverieapp.dev
ENV VITE_API_URL=$VITE_API_URL
ENV CI=true
RUN node_modules/.bin/nx run-many -t build --configuration=production

# 2. Prune node_modules to the backend workspace's PRODUCTION deps (+ the
#    @reverie/shared workspace dep, symlinked into node_modules). Berry-native
#    replacement for the old nx lockfile-prune; the result is copied to the runtime.
RUN node .yarn/releases/yarn-4.17.1.cjs workspaces focus @reverie/backend --production


# ─── Stage 2: ffmpeg ────────────────────────────────────────────────────────
# jellyfin-ffmpeg's portable build. Debian bookworm's 5.1 writes h264_nvenc output whose picture starts about 100 s after
# the sound, and upstream builds of ffmpeg 8 need a newer NVIDIA driver than the server's 535 (NVENC API 12.1). Before
# changing the version, check that the new build opens h264_nvenc on that driver, and update both checksums.
FROM node:22 AS ffmpeg
ARG TARGETARCH
RUN set -eu; \
    version=8.1.3-2; \
    case "$TARGETARCH" in \
        amd64) build=linux64; sha256=1df84d04c4322902dba81c290508cdf3d89524d210b9fe03154bea6c4e3bfbb6 ;; \
        arm64) build=linuxarm64; sha256=6522585818059cc886363fb1dee86ac9b8579fec3b914337fb92974ef9eb9884 ;; \
        *) echo "No ffmpeg build for TARGETARCH: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    curl -fsSL --retry 3 -o /tmp/ffmpeg.tar.xz \
        "https://github.com/jellyfin/jellyfin-ffmpeg/releases/download/v${version}/jellyfin-ffmpeg_${version}_portable_${build}-gpl.tar.xz"; \
    echo "$sha256  /tmp/ffmpeg.tar.xz" | sha256sum -c -; \
    mkdir /ffmpeg; \
    tar -xJf /tmp/ffmpeg.tar.xz -C /ffmpeg ffmpeg ffprobe


# ─── Stage 3: Places ────────────────────────────────────────────────────────
# The dataset that names where a photo was taken, built from the GeoNames dumps (https://www.geonames.org, CC BY 4.0).
# Only the build script is copied in, and only after the download (about 400 MB), so neither a commit nor a change to the
# script fetches the dumps again. Change GEONAMES_DATE to take newer dumps; the backend then looks every photo up again.
FROM node:22 AS places
WORKDIR /places
ARG GEONAMES_DATE=2026-11-30
RUN set -eu; \
    echo "GeoNames dumps as of $GEONAMES_DATE"; \
    mkdir dumps; \
    for file in allCountries.zip admin1CodesASCII.txt admin2Codes.txt countryInfo.txt; do \
        curl -fsSL --retry 3 -o "dumps/$file" "https://download.geonames.org/export/dump/$file"; \
    done; \
    unzip -q dumps/allCountries.zip -d dumps; \
    rm dumps/allCountries.zip
COPY apps/backend/src/scripts/build-places.ts ./
RUN node --max-old-space-size=4096 --experimental-strip-types build-places.ts dumps places.bin


# ─── Stage 4: Runtime ────────────────────────────────────────────────────────
# Built FROM reverie-ocr-base, which provides Node 22 (slim) + Python + PaddleOCR
# and the multi-GB CUDA/cuDNN stack. That base is built separately and rarely (see
# Dockerfile.ocr-base + scripts/deploy.sh), so ordinary code deploys never rebuild
# or re-download CUDA — this stage just layers the built app on top.
# (OCR_BASE is declared in the global scope at the top of this file.)
FROM ${OCR_BASE} AS runtime
WORKDIR /app

# ffmpeg and ffprobe for every caller: /usr/local/bin comes before the base image's /usr/bin on PATH. Running them here
# fails the build, not a job, if they cannot start.
COPY --from=ffmpeg /ffmpeg/ffmpeg /ffmpeg/ffprobe /usr/local/bin/
RUN ffmpeg -version && ffprobe -version

# Copy the focused production node_modules, the built backend, and the workspace lib.
# node_modules/@reverie/shared is a symlink → ../../libs/shared, so libs/shared (with
# its built dist) must be present at the same relative path. No install runs here.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist
COPY --from=builder /app/libs/shared ./libs/shared
COPY --from=builder /app/package.json ./package.json

# The place dataset (see the places stage). Without it photos are stored with no place name.
COPY --from=places /places/places.bin ./data/places.bin

# Copy OCR runner script.
# Must be at apps/backend/ocr_service/ relative to WORKDIR (/app) because
# paddleocr.client.ts resolves: join(process.cwd(), 'apps/backend/ocr_service/ocr_runner.py')
COPY --from=builder /app/apps/backend/ocr_service ./apps/backend/ocr_service

ENV NODE_ENV=production
ENV PYTHON_PATH=/opt/paddleocr-env/bin/python3
ENV PLACES_DATA_PATH=/app/data/places.bin
# Threads shared by sharp and file writes. Thumbnail and OCR jobs keep up to 14 sharp tasks going, which on the default of
# 4 makes an upload's writes wait for seconds. It has to be in the environment before node starts.
ENV UV_THREADPOOL_SIZE=16

EXPOSE 3000

# Create user (in container):
#   docker exec -it reverie-backend node apps/backend/dist/apps/backend/src/scripts/create-user.js
CMD ["node", "apps/backend/dist/main.js"]
