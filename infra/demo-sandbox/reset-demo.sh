#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "Stopping containers and wiping persisted Anvil fork state..."
docker compose down
docker volume rm demo-sandbox_sandbox_data || true

echo "Starting fresh Base fork, gateway, Otterscan, and Caddy..."
docker compose up -d --build

echo "Waiting for gateway health..."
for i in $(seq 1 30); do
  if docker compose exec -T gateway wget -qO- http://127.0.0.1:8787/health >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

./seed-demo-sandbox.sh --force
echo "Fresh demo sandbox is live."
