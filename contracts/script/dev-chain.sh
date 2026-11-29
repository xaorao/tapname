#!/bin/sh
# Starts a local copy of QIE mainnet (same chain id, same contracts, same balances) and deploys the product on it.
# Development only: the keys below are the well-known Anvil test keys and hold nothing real.
set -eu
cd "$(dirname "$0")/.."
PORT="${PORT:-8545}"
RPC="http://127.0.0.1:$PORT"
FORK_URL="${FORK_URL:-https://rpc1mainnet.qie.digital}"

# Anvil test accounts: 0 deploys, 1 is the relayer, 2 signs sponsorships, 3 is the treasury.
DEPLOYER_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
TREASURY=0x90F79bf6EB2c4f870365E785982E1f101E93b906
SPONSOR_SIGNER=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC

# osaka: the local engine needs it for the P-256 check at 0x100, which QIE has natively.
# --prune-history: keep the newest 5000 states in memory and write none to disk. Without it, anvil keeps every old
# state under ~/.foundry/anvil/tmp; a day of test runs left 29 GB there and filled the disk.
anvil --fork-url "$FORK_URL" --chain-id 1990 --hardfork osaka --port "$PORT" --block-time "${BLOCK_TIME:-1}" \
  --no-rate-limit --silent --prune-history 5000 &
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null' INT TERM EXIT

until cast block-number --rpc-url "$RPC" >/dev/null 2>&1; do sleep 0.3; done

TREASURY=$TREASURY SPONSOR_SIGNER=$SPONSOR_SIGNER SPONSOR_DEPOSIT=100000000000000000000 DEPLOYMENT_NAME=local \
  forge script script/Deploy.s.sol --rpc-url "$RPC" --private-key $DEPLOYER_KEY --broadcast --legacy >/dev/null
cp deployments/local.json ../app/src/lib/deployment.json 2>/dev/null || true
echo "QIE mainnet fork ready on $RPC, product deployed: contracts/deployments/local.json"
wait $ANVIL
