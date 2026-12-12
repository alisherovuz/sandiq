#!/usr/bin/env bash
# Puts API keys into the server's .env without them ever appearing on screen or in shell history, then restarts Sandiq.
#   sudo bash /root/sandiq/server/deploy/keys.sh
# Press Enter to keep a value as it is.
set -euo pipefail
ENV_FILE="${ENV_FILE:-/opt/sandiq/server/.env}"
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE yet. Run install.sh first."; exit 1; }

setkey() {
  local name="$1" value="$2"
  [ -z "$value" ] && return 0
  local tmp; tmp="$(mktemp)"
  grep -v "^${name}=" "$ENV_FILE" > "$tmp" || true
  printf '%s=%s\n' "$name" "$value" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"; rm -f "$tmp"
  echo "  $name saved"
}
ask() { local v; if [ "${2:-}" = secret ]; then read -rsp "$1: " v; echo; else read -rp "$1: " v; fi; printf '%s' "$v"; }

echo "Talking Qorbobo. Enter = keep the current value."
setkey FAL_KEY "$(ask 'fal.ai key (fal.ai/dashboard/keys)' secret)"
setkey VOICE_URL "$(ask 'Your own voice service address (Enter = use ElevenLabs)')"
setkey ELEVENLABS_API_KEY "$(ask 'ElevenLabs API key' secret)"
setkey ELEVENLABS_VOICE_ID "$(ask 'ElevenLabs voice id for Qorbobo')"
chmod 600 "$ENV_FILE"
systemctl restart sandiq
sleep 2
systemctl --no-pager --lines=0 status sandiq | head -3
journalctl -u sandiq -n 20 --no-pager | grep -i "talking qorbobo is off" && echo "Still off: it needs FAL_KEY and a voice (VOICE_URL or both ElevenLabs values)." || echo "Done."
