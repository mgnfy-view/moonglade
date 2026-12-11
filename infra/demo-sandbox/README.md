# Moonglade Demo Sandbox Infrastructure

Self-hosted Base mainnet fork (`chainId: 8453`) running on an Ubuntu Docker host behind Caddy automatic HTTPS (`sslip.io`):

- **Anvil** (`ghcr.io/foundry-rs/foundry`): Forks Base mainnet with `--steps-tracing` for Otterscan and periodic state snapshots (`/data/anvil-state.json`). Internal Docker network only.
- **RPC + Faucet Gateway** (`./gateway`):
  - Proxies standard `eth_*`, `net_*`, `ots_*`, and `trace_*` calls to Anvil while blocking `anvil_*`, `evm_*`, `hardhat_*`, `debug_*`, `personal_*`, and unlocked signer methods.
  - Exposes rate-limited `POST /fund` sending `0.1 ETH`, `10,000 USDC`, `5 WETH`, and `1,000` matured `mgNOTE` shares for testing redemption.
  - Exposes `GET /manifest` describing the seeded active Desk (`deskA`) and matured/repaid Note (`noteB`).
- **Otterscan** (`otterscan/otterscan`): Lightweight block & transaction explorer served at `https://$EXPLORER_DOMAIN`.
- **Caddy** (`caddy:2-alpine`): Terminates TLS automatically via Let's Encrypt for `rpc.140-245-31-39.sslip.io` and `explorer.140-245-31-39.sslip.io`.

## Server Commands

```bash
cp .env.example .env
docker compose up -d --build
chmod +x seed-demo-sandbox.sh reset-demo.sh
./seed-demo-sandbox.sh
```
