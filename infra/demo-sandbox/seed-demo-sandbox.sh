#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

FORCE_FLAG=""
if [[ "${1:-}" == "--force" ]]; then
  FORCE_FLAG="--force"
fi

echo "Running demo sandbox seed inside gateway container..."
docker compose exec -T gateway node /app/seed.mjs ${FORCE_FLAG}
echo "Seed completed. Inspect https://$(grep -E '^RPC_DOMAIN=' .env | cut -d= -f2)/manifest"
