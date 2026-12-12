#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

rpc_port=${MOONGLADE_RPC_PORT:-8545}
web_port=${MOONGLADE_WEB_PORT:-5173}
for port in "$rpc_port" "$web_port"; do
  if ! [[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] || (( port > 65535 )); then
    echo "Invalid localhost port: $port" >&2
    exit 1
  fi
  if (echo > "/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "Localhost port $port is already in use." >&2
    exit 1
  fi
done
if [[ "$rpc_port" == "$web_port" ]]; then
  echo "The web and Anvil ports must be distinct." >&2
  exit 1
fi

gateway=../../infra/demo-sandbox/gateway
export ANVIL_URL="http://127.0.0.1:$rpc_port"
export DEMO_CHAIN_ID=31337
export MOONGLADE_RPC_PORT="$rpc_port"
# Always use the disposable Anvil accounts for local fixture transactions.
unset DEMO_TREASURY_PRIVATE_KEY DEMO_DEPLOYER_PRIVATE_KEY
runtime_dir=$(mktemp -d)
export MANIFEST_PATH="$runtime_dir/manifest.json"
cleanup() {
  trap - EXIT INT TERM
  for pid in $(jobs -pr); do kill "$pid" 2>/dev/null || true; done
  wait || true
  rm -f "$MANIFEST_PATH" "$MANIFEST_PATH.tmp"
  rmdir "$runtime_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The raw node is accessible only to local seeders. Browsers sign through the filtered gateway.
anvil --fork-url "${BASE_RPC_URL:-https://mainnet.base.org}" --fork-block-number 54118782 \
  --chain-id "$DEMO_CHAIN_ID" --host 127.0.0.1 --port "$rpc_port" --no-cors --silent 2>/dev/null &
anvil_pid=$!
echo "Starting local Demo at Base block 54118782..."
for ((attempt=0; attempt<90; attempt++)); do
  if chain_id=$(cast chain-id --rpc-url "$ANVIL_URL" 2>/dev/null); then break; fi
  if ! kill -0 "$anvil_pid" 2>/dev/null; then break; fi
  sleep 1
done
if ! kill -0 "$anvil_pid" 2>/dev/null || [[ "${chain_id:-}" != "$DEMO_CHAIN_ID" ]]; then
  echo "Anvil could not start the pinned Base fork. Check Foundry and BASE_RPC_URL archive access." >&2
  exit 1
fi

node "$gateway/seed.mjs" &
wait "$!"
node --experimental-strip-types scripts/seed-local-desk.mjs &
wait "$!"

node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$web_port" --strictPort &
web_pid=$!
wait -n "$anvil_pid" "$web_pid"
