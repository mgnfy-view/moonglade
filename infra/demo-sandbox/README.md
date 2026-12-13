# Moonglade Demo Sandbox Infrastructure

Self-hosted Base mainnet fork (`chainId: 8453`) running on an Ubuntu Docker host behind Caddy automatic HTTPS (`sslip.io`):

- **Anvil** (`ghcr.io/foundry-rs/foundry`): Forks Base mainnet with `--steps-tracing` for Otterscan and periodic state snapshots (`/data/anvil-state.json`). Internal Docker network only.
- **RPC + Faucet Gateway** (`./gateway`):
  - Proxies standard `eth_*`, `net_*`, `ots_*`, and `trace_*` calls to Anvil while blocking `anvil_*`, `evm_*`, `hardhat_*`, `debug_*`, `personal_*`, and unlocked signer methods.
  - Exposes `POST /fund` accepting `address`, `tokenAddress` and a decimal string `amount`. Choose one of the manifest’s `faucetTokens` and request any positive amount covered by the demo treasury. There is no cooldown. Wallets below 0.001 ETH also receive 0.01 ETH for gas.
  - Exposes `GET /manifest` listing faucet tokens and describing the seeded active Desk (`deskA`) and matured/repaid Note (`noteB`).
- **Otterscan** (`otterscan/otterscan`): Lightweight block & transaction explorer served at `https://$EXPLORER_DOMAIN`.
- **Caddy** (`caddy:2-alpine`): Terminates TLS automatically via Let's Encrypt for `rpc.140-245-31-39.sslip.io` and `explorer.140-245-31-39.sslip.io`.

## Faucet discovery

The manifest includes the Anvil fork block, verified market IDs and funded tokens. Discovery combines the paginated Midnight directory for Base, previous market IDs, configured desks and market creation events since the fork. Each maturity is checked separately against Midnight on the fork.

Reading the manifest triggers a background refresh at most once per ten minutes after success. The gateway serves the last snapshot while refreshing and retries after one minute on failure. The refresh only reads the chain. Running the seeder explicitly can also stock new tokens. Loan tokens and collateral are deduplicated by address. The seeder skips registered Moonglade notes, unsupported token metadata and assets it cannot stock and simulate transferring. The gateway checks each request against the manifest and the current treasury balance.

Publish the gateway and web client together. The web client refreshes the manifest every two minutes and when demo settings open. The browser submits the selected manifest address as `tokenAddress`. A symbol alone cannot identify a token.

## Server Commands

```bash
cp .env.example .env
docker compose up -d --build
chmod +x seed-demo-sandbox.sh reset-demo.sh
./seed-demo-sandbox.sh
```
