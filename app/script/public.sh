#!/bin/sh
# Serves the app to the public from this machine, against the real contracts on QIE mainnet.
#   1. builds and starts the app on port 3300 (its own build folder and its own data folder);
#   2. opens a Cloudflare quick tunnel to it (no account needed; its address changes on every start);
#   3. points the fixed public address at that tunnel by redeploying a one-file Vercel project.
# The public address never changes: passkeys are tied to it, so changing it would lock every account out.
# Keys come from ../.secrets/mainnet.env (never committed). The site is up only while this machine is awake.
set -eu
cd "$(dirname "$0")/.."
PUBLIC_HOST="${PUBLIC_HOST:-tapname.vercel.app}"
PORT=3300
SECRETS="../.secrets/mainnet.env"
[ -f "$SECRETS" ] || { echo "missing $SECRETS" >&2; exit 1; }
set -a; . "$SECRETS"; set +a
# the secret the public front door uses to vouch for a visitor's address; made once and kept with the other keys
if [ -z "${MAINNET_FRONT_DOOR_SECRET:-}" ]; then
  MAINNET_FRONT_DOOR_SECRET=$(openssl rand -hex 32)
  printf '\nMAINNET_FRONT_DOOR_SECRET=%s\n' "$MAINNET_FRONT_DOOR_SECRET" >> "$SECRETS"
fi
export FRONT_DOOR_SECRET="$MAINNET_FRONT_DOOR_SECRET"
export NEXT_PUBLIC_DEPLOYMENT=mainnet NEXT_DIST_DIR=.next-public
unset NEXT_PUBLIC_NETWORK NEXT_PUBLIC_RPC_URLS || true
export RELAYER_KEY="$MAINNET_RELAYER_KEY" SPONSOR_KEY="$MAINNET_SPONSOR_KEY" SESSION_SECRET="$MAINNET_SESSION_SECRET"
export DATA_DIR="./data/mainnet" RP_ID="$PUBLIC_HOST" ORIGINS="https://$PUBLIC_HOST" NEXT_PUBLIC_RP_ID="$PUBLIC_HOST"
# the trial float: a separate small wallet, used only to give newcomers $1.10 once each
export FLOAT_KEY="${MAINNET_FLOAT_KEY:-}" FLOAT_MAX_GRANTS="${FLOAT_MAX_GRANTS:-25}"
# set only while the operator runs a test from this machine; empty on a normal start
export FLOAT_EXEMPT_IPS="${FLOAT_EXEMPT_IPS:-}"
unset QIE_PASS_BASE_URL QIE_PASS_PUBLIC_KEY QIE_PASS_SECRET_KEY ALLOW_LOCAL_WEBHOOKS RATE_IP_HOUR || true

pkill -f "next start -p $PORT" 2>/dev/null || true
pkill -f "cloudflared tunnel --url http://localhost:$PORT" 2>/dev/null || true
[ "${SKIP_BUILD:-0}" = "1" ] || pnpm exec next build
# The tunnel keeps idle connections to the app for 90 seconds; the app must keep them longer, or a request sent on a
# connection the app has just closed comes back as a 502.
nohup pnpm exec next start -p $PORT --keepAliveTimeout 120000 > /tmp/tapname-public-app.log 2>&1 &
# keep this machine awake while it serves the site
pkill -f "caffeinate -ims -w" 2>/dev/null || true
nohup caffeinate -ims -w $! > /dev/null 2>&1 &
until curl -s -o /dev/null "http://localhost:$PORT/"; do sleep 1; done

: > /tmp/tapname-tunnel.log
nohup cloudflared tunnel --url "http://localhost:$PORT" --proxy-keepalive-timeout 60s --no-autoupdate > /tmp/tapname-tunnel.log 2>&1 &
TUNNEL=""
for i in $(seq 1 60); do
  TUNNEL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /tmp/tapname-tunnel.log | head -1 || true)
  [ -n "$TUNNEL" ] && break
  sleep 1
done
[ -n "$TUNNEL" ] || { echo "the tunnel did not start; see /tmp/tapname-tunnel.log" >&2; exit 1; }
until curl -s -o /dev/null -m 10 "$TUNNEL/"; do sleep 2; done

cd ../hosting/proxy
# The middleware forwards every request and vouches for the visitor; the rewrites are kept only as a fallback, and a
# request that arrives through them is not vouched for, so it is counted as one shared visitor.
printf 'export const ORIGIN = "%s";\nexport const SECRET = "%s";\n' "$TUNNEL" "$FRONT_DOOR_SECRET" > origin.js
chmod 600 origin.js
printf '{\n  "rewrites": [\n    { "source": "/", "destination": "%s/" },\n    { "source": "/:path*", "destination": "%s/:path*" }\n  ]\n}\n' "$TUNNEL" "$TUNNEL" > vercel.json
vercel deploy --prod --yes > /tmp/tapname-vercel.log 2>&1 || { cat /tmp/tapname-vercel.log >&2; exit 1; }
echo "public: https://$PUBLIC_HOST  ->  $TUNNEL  ->  localhost:$PORT"
