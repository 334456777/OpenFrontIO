#!/usr/bin/env bash
# Installs the self-hosted build as a separate local copy to play, in
# <repo>/local-play/, independent of the development checkout.
#
#   deploy/self-hosted/local-install.sh            # the bundle already in .deploy/dist
#   deploy/self-hosted/local-install.sh <commit>   # build that commit first
#
# Then double-click local-play/开始游戏.cmd (http://localhost:9100/openfrontio/).
# Uses the same bundle as the Pi; launcher.mjs stands in for nginx.
set -euo pipefail
# POSIX form (/c/...): a "C:/..." path would split PATH at its colon.
ROOT="$(cd "$(git rev-parse --show-toplevel)" && pwd)"
cd "$ROOT"
# shellcheck disable=SC1091
. deploy/self-hosted/deploy.conf

NODE_DIR="node-v24.24.0-win-x64"
if [ -d "$ROOT/$NODE_DIR" ]; then
  export PATH="$ROOT/$NODE_DIR:$PATH"
fi
export npm_config_cache="$ROOT/.npm-cache"

if [ -n "${1:-}" ] || [ ! -f .deploy/dist/COMMIT ]; then
  deploy/self-hosted/build.sh "${1:-HEAD}"
fi
SHA="$(cat .deploy/dist/COMMIT)"
SHORT="${SHA:0:12}"
DEST="$ROOT/local-play"

echo "== installing $SHORT into $DEST"
mkdir -p "$DEST/releases" "$DEST/logs"
rm -rf "$DEST/releases/$SHORT"
cp -r .deploy/dist "$DEST/releases/$SHORT"
(cd "$DEST/releases/$SHORT" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
cp deploy/self-hosted/local/launcher.mjs "$DEST/"
printf '%s\n' "$SHORT" > "$DEST/current"

if [ ! -f "$DEST/server.env" ]; then
  cat > "$DEST/server.env" <<EOF
# Read by launcher.mjs. Same settings as the Pi (see pi/README.md).
GAME_ENV=dev
NUM_WORKERS=$NUM_WORKERS
DOMAIN=localhost
TURNSTILE_SITE_KEY=1x00000000000000000000AA
CDN_BASE=${BASE_PATH%/}
API_KEY=self-hosted-no-api
ADMIN_BOT_API_KEY=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
EOF
fi

if [ -d "$ROOT/$NODE_DIR" ]; then
  NODE_EXE="%~dp0..\\$NODE_DIR\\node.exe"
else
  NODE_EXE="node"
fi
printf '%s\r\n' \
  "@echo off" \
  "rem Plays the local copy: http://localhost:9100/openfrontio/ . Close this window to stop." \
  "cd /d \"%~dp0\"" \
  "set /p REL=<current" \
  "\"$NODE_EXE\" launcher.mjs \"releases\\%REL%\" 9100 --open" \
  "pause" > "$DEST/开始游戏.cmd"

# Keep the newest two releases (never the current one).
ls -1t "$DEST/releases" | tail -n +3 | while read -r old; do
  [ "$old" = "$SHORT" ] || rm -rf "${DEST:?}/releases/$old"
done
echo "== done: double-click local-play/开始游戏.cmd"
