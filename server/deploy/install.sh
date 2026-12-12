#!/usr/bin/env bash
# Sandiq installer for a fresh or existing Ubuntu 22.04 / 24.04 server (Hetzner or any other).
# Safe to run again: it updates the code, keeps the database and the .env, and restarts the service.
#
#   sudo bash install.sh
#
# Settings can be passed as environment variables (otherwise the installer asks):
#   DOMAIN          sandiq.example.uz  (an A record must already point at this server).
#                   Empty = a free address made from the server's IP, like sandiq-65-21-1-2.nip.io.
#                   To move to a real domain later: DOMAIN=app.sandiq.uz bash install.sh
#   BOT_TOKEN       from @BotFather
#   CARD_NUMBER     card for payments,  CARD_HOLDER  name under it
#   ADMIN_IDS       your Telegram user id(s), comma separated
#   ADMIN_CHAT_ID   chat where receipts arrive (your own id works too)
#   SUPPORT_HANDLE  username shown by /paysupport, without @
#   APP_PORT        local port for the app (default 8787)
#   CODE_DIR        where the code is right now (default: the folder this script sits in, two levels up)
set -euo pipefail

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
die()  { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }
ask()  { local var="$1" prompt="$2" secret="${3:-}"; if [ -z "${!var:-}" ]; then if [ -t 0 ]; then if [ -n "$secret" ]; then read -rsp "$prompt: " "$var"; echo; else read -rp "$prompt: " "$var"; fi; fi; fi; }

[ "$(id -u)" = 0 ] || die "Run it as root: sudo bash install.sh"
. /etc/os-release
[ "${ID:-}" = ubuntu ] || [ "${ID:-}" = debian ] || die "This installer is for Ubuntu or Debian."

APP_DIR=/opt/sandiq
APP_PORT="${APP_PORT:-8787}"
CODE_DIR="${CODE_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
[ -f "$CODE_DIR/server/package.json" ] || die "Cannot find the Sandiq code in $CODE_DIR"

public_ip() {
  local ip
  ip="$(curl -4 -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
  [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}')"
  printf '%s' "$ip"
}
free_domain() { local ip; ip="$(public_ip)"; [ -n "$ip" ] || die "Could not find this server's public IP. Pass DOMAIN=... instead."; printf 'sandiq-%s.nip.io' "${ip//./-}"; }

# ---------- settings ----------
ENV_FILE="$APP_DIR/server/.env"
NEW_DOMAIN="${DOMAIN:-}"
if [ ! -f "$ENV_FILE" ]; then
  ask DOMAIN "Domain for the app (Enter = free address from this server's IP)"
  [ -n "${DOMAIN:-}" ] || DOMAIN="$(free_domain)"
  echo "Address: https://$DOMAIN"
  ask BOT_TOKEN "Bot token from @BotFather" secret
  ask ADMIN_IDS "Your Telegram user id (admins, comma separated)"
  ask ADMIN_CHAT_ID "Chat id for payment receipts (Enter = same as your id)"
  ask CARD_NUMBER "Card number for payments (Enter = later)"
  ask CARD_HOLDER "Name shown under the card (Enter = none)"
  ask SUPPORT_HANDLE "Support username without @ (Enter = none)"
    [ -n "${BOT_TOKEN:-}" ] || die "BOT_TOKEN is required"
  ADMIN_CHAT_ID="${ADMIN_CHAT_ID:-${ADMIN_IDS%%,*}}"
else
  DOMAIN="$(grep -E '^WEB_URL=' "$ENV_FILE" | sed -E 's#^WEB_URL=https?://##; s#/.*##')"
  APP_PORT="$(grep -E '^PORT=' "$ENV_FILE" | cut -d= -f2 || echo "$APP_PORT")"
  if [ -n "$NEW_DOMAIN" ] && [ "$NEW_DOMAIN" != "$DOMAIN" ]; then
    echo "Moving from $DOMAIN to $NEW_DOMAIN"
    sed -i -E "s#^WEB_URL=.*#WEB_URL=https://$NEW_DOMAIN#" "$ENV_FILE"
    DOMAIN="$NEW_DOMAIN"
  fi
fi

# ---------- packages ----------
say "1/7 Packages: Node 22, ffmpeg, PostgreSQL"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg rsync ffmpeg postgresql >/dev/null
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
node -v

# ---------- code ----------
say "2/7 Code into $APP_DIR"
id sandiq >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin sandiq
mkdir -p "$APP_DIR"
if [ "$(cd "$CODE_DIR" && pwd)" != "$APP_DIR" ]; then
  if command -v rsync >/dev/null; then
    rsync -a --delete --exclude node_modules --exclude 'server/data' --exclude 'server/.env' --exclude '.git' "$CODE_DIR"/ "$APP_DIR"/
  else
    tar -C "$CODE_DIR" --exclude=node_modules --exclude=./server/data --exclude=./server/.env --exclude=./.git -cf - . | tar -C "$APP_DIR" -xf -
  fi
fi
cd "$APP_DIR/server"
npm ci --omit=dev --no-audit --no-fund --loglevel=error
mkdir -p "$APP_DIR/server/data/media"

# ---------- database ----------
say "3/7 Database"
DB_PASS_FILE="$APP_DIR/server/data/.dbpass"
if [ ! -f "$DB_PASS_FILE" ]; then head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28 > "$DB_PASS_FILE"; fi
DB_PASS="$(cat "$DB_PASS_FILE")"
sudo -u postgres psql -qtAc "SELECT 1 FROM pg_roles WHERE rolname='sandiq'" | grep -q 1 || sudo -u postgres psql -qc "CREATE ROLE sandiq LOGIN PASSWORD '$DB_PASS'"
sudo -u postgres psql -qc "ALTER ROLE sandiq PASSWORD '$DB_PASS'"
sudo -u postgres psql -qtAc "SELECT 1 FROM pg_database WHERE datname='sandiq'" | grep -q 1 || sudo -u postgres createdb -O sandiq sandiq

# ---------- .env ----------
say "4/7 Settings"
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  cat > "$ENV_FILE" <<EOF
BOT_TOKEN=$BOT_TOKEN
BOT_USERNAME=sandiq_app
WEB_URL=https://$DOMAIN
DATABASE_URL=postgres://sandiq:$DB_PASS@127.0.0.1:5432/sandiq
PORT=$APP_PORT
HOST=127.0.0.1
BOT_MODE=webhook
LINK_MODE=startapp
UNLOCK_AT=2027-01-01T00:00:00+05:00
ADMIN_IDS=${ADMIN_IDS:-}
ADMIN_CHAT_ID=${ADMIN_CHAT_ID:-}
CARD_NUMBER=${CARD_NUMBER:-}
CARD_HOLDER=${CARD_HOLDER:-}
SUPPORT_HANDLE=${SUPPORT_HANDLE:-}
PAY_LINK=
PAY_WEBHOOK_SECRET=
VOICE_URL=
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
FAL_KEY=
TALK_MODEL=veed/fabric-1.0
TALK_PARAMS={"resolution":"720p"}
TALK_FREE_NEW_PER_DAY=200
IP_SALT=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
TRUST_PROXY=1
MEDIA_DIR=./data/media
SEND_PER_SECOND=25
PAID_BROADCAST=0
WORKERS=1
ANTHROPIC_API_KEY=
MODERATION_LLM=0
WRITER_LLM=0
EOF
  echo "Wrote $ENV_FILE"
else
  echo "Kept the existing $ENV_FILE"
  # settings added in newer versions: add them empty, never touch values that are already there
  for kv in 'ELEVENLABS_API_KEY=' 'ELEVENLABS_VOICE_ID=' 'FAL_KEY=' 'TALK_MODEL=veed/fabric-1.0' 'TALK_PARAMS={"resolution":"720p"}' 'TALK_FREE_NEW_PER_DAY=200'; do
    grep -q "^${kv%%=*}=" "$ENV_FILE" || echo "$kv" >> "$ENV_FILE"
  done
fi
chown -R sandiq:sandiq "$APP_DIR"
chmod 600 "$ENV_FILE"

# ---------- service ----------
say "5/7 Service"
cat > /etc/systemd/system/sandiq.service <<EOF
[Unit]
Description=Sandiq bot and mini app
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=sandiq
WorkingDirectory=$APP_DIR/server
ExecStart=$(command -v node) --env-file=.env src/index.js
Restart=always
RestartSec=2
Environment=NODE_ENV=production
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --quiet sandiq
systemctl restart sandiq

# ---------- https ----------
say "6/7 HTTPS for $DOMAIN"
if systemctl is-active --quiet nginx; then
  echo "Nginx is already running here, so Sandiq is added to it."
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null
  cat > /etc/nginx/sites-available/sandiq <<EOF
server {
  listen 80;
  server_name $DOMAIN;
  client_max_body_size 4m;
  location / {
    proxy_pass http://127.0.0.1:$APP_PORT;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
  }
}
EOF
  ln -sf /etc/nginx/sites-available/sandiq /etc/nginx/sites-enabled/sandiq
  nginx -t && systemctl reload nginx
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || echo "certbot failed: check that $DOMAIN points at this server, then run: certbot --nginx -d $DOMAIN"
else
  if ! command -v caddy >/dev/null; then
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq && apt-get install -y -qq caddy >/dev/null
  fi
  touch /etc/caddy/Caddyfile
  if ! grep -q "^$DOMAIN {" /etc/caddy/Caddyfile; then
    # an untouched default Caddyfile serves a demo page on :80; replace it, keep anything else
    if grep -q '^:80 {' /etc/caddy/Caddyfile && grep -q 'file_server' /etc/caddy/Caddyfile && [ "$(grep -c '{' /etc/caddy/Caddyfile)" -le 2 ]; then : > /etc/caddy/Caddyfile; fi
    printf '\n%s {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$APP_PORT" >> /etc/caddy/Caddyfile
  fi
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
  systemctl enable --quiet caddy
  systemctl reload caddy 2>/dev/null || systemctl restart caddy
fi
if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi

# ---------- check ----------
say "7/7 Check"
for i in $(seq 1 30); do curl -fsS "http://127.0.0.1:$APP_PORT/healthz" >/dev/null 2>&1 && break; sleep 1; done
if curl -fsS "http://127.0.0.1:$APP_PORT/healthz" >/dev/null 2>&1; then echo "App: running on port $APP_PORT"; else journalctl -u sandiq -n 40 --no-pager; die "The app did not start. The log is above."; fi
sleep 3
if curl -fsS "https://$DOMAIN/healthz" >/dev/null 2>&1; then echo "HTTPS: https://$DOMAIN works"; else echo "HTTPS: not answering yet. If the domain was just pointed here, wait a few minutes; the certificate comes by itself."; fi
journalctl -u sandiq -n 8 --no-pager | sed 's/^/  /'
say "Done. Open @sandiq_app in Telegram and send /start."
echo "Update later:  cd $CODE_DIR && git pull && sudo bash server/deploy/install.sh"
echo "Logs:          journalctl -u sandiq -f"
