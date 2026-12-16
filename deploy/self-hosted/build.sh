#!/usr/bin/env bash
# Builds the self-hosted bundle for one commit, locally.
#
#   deploy/self-hosted/build.sh [commit]     (default: HEAD)
#
# Works from `git archive <commit>`, never the working tree, so what is built
# is exactly what the fork publishes as its source. In that copy it:
#   1. drops OpenFront's proprietary/ assets and writes this fork's
#      replacements in their place (make-assets.mjs),
#   2. gives the build its own title (brand.mjs; LICENSE section 7(c)),
#   3. builds the client for the sub-path BASE_PATH, with the footer's
#      source link pointing at <SOURCE_REPO>/tree/<commit>,
# and assembles .deploy/dist: what the Dockerfile's final stage would hold.
set -euo pipefail
# Git Bash would rewrite "/openfrontio/" into a Windows path before node
# sees it, so the base path travels in this one excluded variable (file path
# arguments still need converting). No effect outside Git Bash.
export MSYS2_ENV_CONV_EXCL=OPENFRONT_BASE_PATH

# POSIX form (/c/...): a "C:/..." path would split PATH at its colon.
ROOT="$(cd "$(git rev-parse --show-toplevel)" && pwd)"
cd "$ROOT"
# shellcheck disable=SC1091
. deploy/self-hosted/deploy.conf

SHA="$(git rev-parse --verify "${1:-HEAD}^{commit}")"
WORK="$ROOT/.deploy/build"
DIST="$ROOT/.deploy/dist"

# Prefer the Node 24 kept in the repo folder (see CLAUDE.local.md), if any.
if [ -d "$ROOT/node-v24.24.0-win-x64" ]; then
  export PATH="$ROOT/node-v24.24.0-win-x64:$PATH"
fi
export npm_config_cache="$ROOT/.npm-cache"

echo "== building $SHA"
rm -rf "$WORK" "$DIST"
mkdir -p "$WORK" "$DIST"
git archive --format=tar "$SHA" | tar -x -C "$WORK"

rm -rf "$WORK/proprietary"
node "$WORK/deploy/self-hosted/make-assets.mjs" "$WORK/proprietary" "$ZH_TITLE" "基于 OpenFront"
OPENFRONT_BASE_PATH="$BASE_PATH" \
  node "$WORK/deploy/self-hosted/brand.mjs" "$WORK" "$ZH_TITLE" "$EN_TITLE"

(
  cd "$WORK"
  npm ci --ignore-scripts --no-audit --no-fund
  OPENFRONT_BASE_PATH="$BASE_PATH" \
    VITE_OPENFRONT_SOURCE_URL="$SOURCE_REPO/tree/$SHA" \
    GIT_COMMIT="$SHA" \
    npm run build-prod
)

echo "== assembling $DIST"
# Source as committed (the server runs it with tsx), minus OpenFront's
# proprietary assets and the map sources (maps ship inside static/).
git archive --format=tar "$SHA" | tar -x -C "$DIST" --exclude=proprietary --exclude=resources/maps
# Plus what the build produced or branded.
cp -r "$WORK/static" "$DIST/static"
cp -r "$WORK/resources/lang" "$WORK/resources/manifest.json" "$DIST/resources/"
cp "$WORK/index.html" "$DIST/index.html"
echo "$SHA" > "$DIST/COMMIT"
du -sh "$DIST" | awk '{print "== bundle size: " $1}'
