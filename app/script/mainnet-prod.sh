#!/bin/sh
# Builds and serves the production app against the product's real contracts on QIE MAINNET (chain 1990),
# listed in contracts/deployments/mainnet.json. The keys come from ../.secrets/mainnet.env (never committed):
# the relayer pays gas from a small float, and the sponsor key signs gas approvals. Real money moves here.
set -eu
cd "$(dirname "$0")/.."
SECRETS="../.secrets/mainnet.env"
[ -f "$SECRETS" ] || { echo "missing $SECRETS" >&2; exit 1; }
set -a
. "$SECRETS"
set +a
export NEXT_PUBLIC_DEPLOYMENT=mainnet
unset NEXT_PUBLIC_NETWORK NEXT_PUBLIC_RPC_URLS || true
export RELAYER_KEY="$MAINNET_RELAYER_KEY"
export SPONSOR_KEY="$MAINNET_SPONSOR_KEY"
export SESSION_SECRET="${MAINNET_SESSION_SECRET:?add MAINNET_SESSION_SECRET to $SECRETS}"
export DATA_DIR="${DATA_DIR:-./data/mainnet}"
[ "${SKIP_BUILD:-0}" = "1" ] || pnpm build
exec pnpm start
