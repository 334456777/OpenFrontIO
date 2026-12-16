#!/usr/bin/env bash
# Starts the game servers (master + workers) with the Node runtime kept in
# this folder. pm2 runs this (ecosystem.config.cjs); settings are in
# server.env next to it (made by deploy.sh on first install, mode 600).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export PATH="$HERE/node/bin:$PATH"
set -a
# shellcheck disable=SC1091
. "$HERE/server.env"
GIT_COMMIT="$(cat "$HERE/app/COMMIT")"
set +a
cd "$HERE/app"
exec node node_modules/tsx/dist/cli.mjs src/server/Server.ts
