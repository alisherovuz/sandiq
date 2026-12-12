#!/usr/bin/env bash
# Puts API keys into the server's .env without them appearing on screen or in shell history,
# checks each key with its service, then restarts Sandiq.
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
current() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2- || true; }
ask() { local v; if [ "${2:-}" = secret ]; then read -rsp "$1: " v; echo >&2; else read -rp "$1: " v; fi; printf '%s' "$v"; }
# keys go to curl through a pipe, never on its command line
hdr() { printf '%s: %s\n' "$1" "$2"; }

echo "Enter = keep the current value."
echo
echo "1. Claude (writes the tabrik texts). Make a key at console.anthropic.com > API keys; it starts with sk-ant-api03-"
CLAUDE="$(ask 'Claude API key' secret)"
if [ -n "$CLAUDE" ]; then
  code="$(hdr x-api-key "$CLAUDE" | curl -s -o /dev/null -w '%{http_code}' -H @- -H 'anthropic-version: 2023-06-01' https://api.anthropic.com/v1/models || true)"
  if [ "$code" = 200 ]; then setkey ANTHROPIC_API_KEY "$CLAUDE"; setkey WRITER_LLM 1; else echo "  Claude did not accept this key (HTTP $code). Not saved."; fi
fi

echo
echo "2. ElevenLabs (Qorbobo's voice)"
EL="$(ask 'ElevenLabs API key' secret)"
[ -n "$EL" ] || EL="$(current ELEVENLABS_API_KEY)"
VOICE="$(ask 'Voice name or id (for example: sandiq)')"
if [ -n "$EL" ]; then
  voices="$(hdr xi-api-key "$EL" | curl -s -H @- https://api.elevenlabs.io/v1/voices || true)"
  if ! printf '%s' "$voices" | grep -q '"voices"'; then
    echo "  ElevenLabs did not accept this key. Not saved."
  else
    setkey ELEVENLABS_API_KEY "$EL"
    if [ -n "$VOICE" ]; then
      id="$(printf '%s' "$voices" | VOICE="$VOICE" node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const w=process.env.VOICE.trim().toLowerCase();const l=JSON.parse(s).voices||[];const v=l.find(x=>x.voice_id===process.env.VOICE.trim())||l.find(x=>(x.name||"").trim().toLowerCase()===w)||l.find(x=>(x.name||"").toLowerCase().includes(w));if(v)console.log(v.voice_id+" "+v.name);else console.error("  Voices on this account: "+l.map(x=>x.name).join(", "))})')"
      if [ -n "$id" ]; then setkey ELEVENLABS_VOICE_ID "${id%% *}"; echo "  Voice: ${id#* }"; else echo "  No voice called \"$VOICE\" on this account. Not saved."; fi
    fi
  fi
fi

echo
echo "3. Optional: fal.ai, only if you want the photo Qorbobo instead of the drawn one (TALK_MODE=photo). Enter = skip"
setkey FAL_KEY "$(ask 'fal.ai key' secret)"

echo
echo "4. Your own voice service instead of ElevenLabs (Enter = skip)"
setkey VOICE_URL "$(ask 'Voice service address')"

chmod 600 "$ENV_FILE"
systemctl restart sandiq
sleep 3
echo
journalctl -u sandiq --since "-10s" --no-pager -o cat | grep -E "listening|Qorbobo|Inline|failed" || true
