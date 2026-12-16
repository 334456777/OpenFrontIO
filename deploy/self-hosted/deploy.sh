#!/usr/bin/env bash
# Builds locally and deploys to the Pi.
#
#   deploy/self-hosted/deploy.sh [commit]     (default: HEAD)
#
# Refuses a commit that is not the tip of the fork's SOURCE_BRANCH: the
# site's footer links that commit as its source (AGPL-3.0 section 13), so it
# has to be published before it is served.
set -euo pipefail

# POSIX form (/c/...): a "C:/..." path would split PATH at its colon.
ROOT="$(cd "$(git rev-parse --show-toplevel)" && pwd)"
cd "$ROOT"
# shellcheck disable=SC1091
. deploy/self-hosted/deploy.conf

SHA="$(git rev-parse --verify "${1:-HEAD}^{commit}")"
SHORT="${SHA:0:12}"

PUBLISHED="$(git ls-remote "$SOURCE_REMOTE" "refs/heads/$SOURCE_BRANCH" | cut -f1)"
if [ "$PUBLISHED" != "$SHA" ]; then
  echo "refusing: $SHA is not the tip of $SOURCE_REMOTE/$SOURCE_BRANCH (${PUBLISHED:-missing})." >&2
  echo "push it first: git push $SOURCE_REMOTE HEAD:$SOURCE_BRANCH" >&2
  exit 1
fi

deploy/self-hosted/build.sh "$SHA"
DIST="$ROOT/.deploy/dist"

echo "== preparing $PI_HOST:~/$PI_DIR"
ssh "$PI_HOST" bash -s -- "$PI_DIR" "$NODE_VERSION" "$NPM_VERSION" "$NUM_WORKERS" "${BASE_PATH%/}" <<'REMOTE'
set -euo pipefail
DIR="$HOME/$1"; NODE_VERSION="$2"; NPM_VERSION="$3"; NUM_WORKERS="$4"; CDN_BASE="$5"
mkdir -p "$DIR/releases" "$DIR/logs" "$DIR/.npm-cache"
if [ ! -x "$DIR/node/bin/node" ] || [ "$("$DIR/node/bin/node" --version)" != "$NODE_VERSION" ]; then
  echo "installing Node $NODE_VERSION (linux-arm64) into $DIR/node"
  tmp="$(mktemp -d)"
  name="node-$NODE_VERSION-linux-arm64.tar.xz"
  curl -fsSL -o "$tmp/$name" "https://nodejs.org/dist/$NODE_VERSION/$name"
  curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | grep " $name\$" > "$tmp/sum"
  (cd "$tmp" && sha256sum -c sum)
  rm -rf "$DIR/node"
  mkdir -p "$DIR/node"
  tar -xJf "$tmp/$name" -C "$DIR/node" --strip-components=1
  rm -rf "$tmp"
fi
if [ "$(PATH="$DIR/node/bin:$PATH" npm --version)" != "$NPM_VERSION" ]; then
  PATH="$DIR/node/bin:$PATH" npm_config_cache="$DIR/.npm-cache" \
    npm install --global --ignore-scripts --prefix "$DIR/node" "npm@$NPM_VERSION" >/dev/null
fi
if [ ! -f "$DIR/server.env" ]; then
  umask 077
  cat > "$DIR/server.env" <<EOF
# Read by run.sh. Dev mode: production mode needs OpenFront's closed account API.
GAME_ENV=dev
NUM_WORKERS=$NUM_WORKERS
DOMAIN=localhost
TURNSTILE_SITE_KEY=1x00000000000000000000AA
CDN_BASE=$CDN_BASE
# Only sent to the (absent) official API.
API_KEY=self-hosted-no-api
ADMIN_BOT_API_KEY=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
EOF
fi
REMOTE

echo "== uploading release $SHORT"
tar -C "$DIST" -czf - . | ssh "$PI_HOST" "rm -rf ~/$PI_DIR/releases/$SHORT && mkdir -p ~/$PI_DIR/releases/$SHORT && tar -xzf - -C ~/$PI_DIR/releases/$SHORT"

echo "== installing runtime dependencies and switching"
ssh "$PI_HOST" bash -s -- "$PI_DIR" "$SHORT" "$KEEP_RELEASES" "$DOMAIN" <<'REMOTE'
set -euo pipefail
DIR="$HOME/$1"; SHORT="$2"; KEEP="$3"; DOMAIN="$4"
REL="$DIR/releases/$SHORT"
export PATH="$DIR/node/bin:$PATH" npm_config_cache="$DIR/.npm-cache"
(cd "$REL" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)

PI="$REL/deploy/self-hosted/pi"
cp "$PI/run.sh" "$PI/ecosystem.config.cjs" "$DIR/"
chmod +x "$DIR/run.sh"
sed "s/{{COMMIT}}/$(cat "$REL/COMMIT")/g" "$PI/README.md" > "$DIR/README.md"
ln -sfn "releases/$SHORT" "$DIR/app"

SITE="/etc/nginx/sites-available/$DOMAIN"
if ! sudo -n cmp -s "$PI/nginx-$DOMAIN.conf" "$SITE"; then
  echo "updating nginx site $DOMAIN"
  sudo -n cp "$SITE" "$SITE.bak" 2>/dev/null || true
  sudo -n install -m 644 "$PI/nginx-$DOMAIN.conf" "$SITE"
  sudo -n ln -sfn "$SITE" "/etc/nginx/sites-enabled/$DOMAIN"
  sudo -n nginx -t
  sudo -n systemctl reload nginx
fi

ROTATE=/etc/logrotate.d/openfrontio
if ! sudo -n cmp -s "$PI/logrotate-openfrontio" "$ROTATE"; then
  echo "updating $ROTATE"
  sudo -n install -m 644 -o root -g root "$PI/logrotate-openfrontio" "$ROTATE"
  sudo -n logrotate -d "$ROTATE" >/dev/null 2>&1 || echo "warning: logrotate -d rejected $ROTATE" >&2
fi

cd "$DIR"
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save >/dev/null

# Keep the newest $KEEP releases (never the live one).
ls -1t "$DIR/releases" | tail -n +"$((KEEP + 1))" | while read -r old; do
  [ "$old" = "$SHORT" ] || rm -rf "${DIR:?}/releases/$old"
done

for i in $(seq 1 30); do
  curl -fsS -o /dev/null http://127.0.0.1:3000/api/health && break
  sleep 2
done
curl -fsS http://127.0.0.1:3000/api/health >/dev/null && echo "== server healthy"
REMOTE

echo "== deployed $SHA to https://$DOMAIN${BASE_PATH}"
