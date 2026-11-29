#!/bin/sh
# Builds and serves the production app against QIE TESTNET (chain 1983), using the contracts in
# contracts/deployments/testnet.json and the throwaway keys in ../.secrets/testnet.env (never committed).
set -eu
cd "$(dirname "$0")/.."
SECRETS="../.secrets/testnet.env"
[ -f "$SECRETS" ] || { echo "missing $SECRETS: create the throwaway testnet keys first" >&2; exit 1; }
set -a
. "$SECRETS"
set +a
export NEXT_PUBLIC_NETWORK=testnet
export RELAYER_KEY="$TESTNET_RELAYER_KEY"
export SPONSOR_KEY="$TESTNET_SPONSOR_KEY"
export SESSION_SECRET="${TESTNET_SESSION_SECRET:?add TESTNET_SESSION_SECRET to $SECRETS}"
export DATA_DIR="${DATA_DIR:-./data/testnet}"
# Automated test runs come from one connection; real visitors keep the normal limits.
export RATE_IP_HOUR="${RATE_IP_HOUR:-100000}"
export RATE_SENDER_HOUR="${RATE_SENDER_HOUR:-1000}"
export RATE_SENDER_DAY="${RATE_SENDER_DAY:-5000}"
# Webhook tests post to a receiver on this machine.
export ALLOW_LOCAL_WEBHOOKS=1
[ "${SKIP_BUILD:-0}" = "1" ] || pnpm build
exec pnpm start
