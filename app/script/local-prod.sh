#!/bin/sh
# Builds and serves the production app against the local copy of QIE mainnet (contracts/script/dev-chain.sh).
# The keys are the well-known Anvil test keys: they hold nothing real and are for this local chain only.
set -eu
cd "$(dirname "$0")/.."
export NEXT_PUBLIC_RPC_URLS="http://127.0.0.1:8545"
export RELAYER_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
export SPONSOR_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
export SESSION_SECRET="local-production-test-secret-not-for-real-use"
export DATA_DIR="${DATA_DIR:-./data/e2e}"
export RATE_IP_HOUR="${RATE_IP_HOUR:-100000}"
# Webhook tests post to a receiver on this machine, which a real deployment refuses.
export ALLOW_LOCAL_WEBHOOKS=1
# The trial float: Anvil test account 6 on the local chain. Plenty of grants, since every test run comes from here.
export FLOAT_KEY="${FLOAT_KEY:-0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e}"
export FLOAT_MAX_GRANTS="${FLOAT_MAX_GRANTS:-100000}" FLOAT_PER_IP_DAY="${FLOAT_PER_IP_DAY:-100000}"
# QIE Pass points at a stand-in that the QIE Pass browser test starts on this machine; the keys are made up.
# When that test is not running nothing answers there, which the app treats as "could not check": no mark shown.
export QIE_PASS_BASE_URL="${QIE_PASS_BASE_URL:-http://127.0.0.1:4599}"
export QIE_PASS_PUBLIC_KEY="${QIE_PASS_PUBLIC_KEY:-pk_test_local_stand_in}"
export QIE_PASS_SECRET_KEY="${QIE_PASS_SECRET_KEY:-sk_test_local_stand_in}"
[ "${SKIP_BUILD:-0}" = "1" ] || pnpm build
exec pnpm start
