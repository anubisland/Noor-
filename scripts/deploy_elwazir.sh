#!/usr/bin/env bash
# Build the Noor PWA for the domain root and deploy it to noor-quran.elwazir.org.
set -euo pipefail
cd "$(dirname "$0")/.."

SLUG="noor-quran"
HOST="admin@ssh.elwazir.org"
DEST="/mnt/ZFS/elwazir-apps/www/${SLUG}"
SSH_CMD='ssh -o ProxyCommand="cloudflared access ssh --hostname %h"'

(
  cd noor-app
  npm install --legacy-peer-deps --no-audit --no-fund
  rm -rf dist
  BASE_PATH=/ NODE_OPTIONS="--max-old-space-size=8192" npx expo export -p web
)

OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
rsync -a --exclude='.*' --exclude='*.map' --exclude='.env*' --exclude='*.pem' --exclude='*.key' \
  noor-app/dist/ "$OUT/"

# Same index.html tweaks the GitHub Pages workflow applies (RTL, title, manifest).
sed -i.bak \
  -e 's/<html lang="en">/<html lang="ar" dir="rtl">/' \
  -e 's|<title>.*</title>|<title>نور القرآن الكريم</title>|' \
  -e 's|</head>|  <meta name="theme-color" content="#FFFFFF" />\n  <link rel="manifest" href="/manifest.json" />\n</head>|' \
  "$OUT/index.html"
rm -f "$OUT/index.html.bak"

if [[ ! -f "$OUT/index.html" ]]; then
  echo "index.html missing from build output; refusing to deploy" >&2
  exit 1
fi

eval "$SSH_CMD" "$HOST" "mkdir -p '$DEST'"
rsync -az --delete -e "$SSH_CMD" "$OUT/" "$HOST:$DEST/"
echo "Deployed to https://${SLUG}.elwazir.org/"
