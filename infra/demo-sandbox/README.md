# Moonglade Demo Sandbox Infrastructure

Self-hosted Base mainnet fork (`chainId: 8453`) running on an Ubuntu Docker host behind Caddy automatic HTTPS (`sslip.io`):

- **Anvil** (`ghcr.io/foundry-rs/foundry`): Forks Base mainnet with `--steps-tracing` for Otterscan and periodic state snapshots (`/data/anvil-state.json`). Internal Docker network only.
- **RPC + Faucet Gateway** (`./gateway`):
  - Proxies standard `eth_*`, `net_*`, `ots_*`, and `trace_*` calls to Anvil while blocking `anvil_*`, `evm_*`, `hardhat_*`, `debug_*`, `personal_*`, and unlocked signer methods.
  - Exposes `POST /fund` accepting `address`, `tokenAddress` and a decimal string `amount`. Choose one of the manifest’s `faucetTokens` and enter a positive amount in the token’s native precision. The gateway adds the requested amount to the recipient’s current balance with `anvil_dealERC20` and verifies the result. It tops up wallets below 0.001 ETH to 0.01 ETH with `anvil_setBalance`. Desk setup can request a gas-only top-up to 0.03 ETH when below 0.02 ETH. Funding creates no transfer or transaction hash.
  - Exposes `GET /manifest` listing faucet tokens and describing the seeded active Desk (`deskA`) and matured/repaid Note (`noteB`).
- **Otterscan** (`otterscan/otterscan`): Lightweight block & transaction explorer served at `https://$EXPLORER_DOMAIN`.
- **Caddy** (`caddy:2-alpine`): Terminates TLS automatically via Let's Encrypt for `rpc.140-245-31-39.sslip.io` and `explorer.140-245-31-39.sslip.io`.

## Faucet discovery

The manifest includes the Anvil fork block, verified market IDs and eligible tokens. Discovery combines the paginated Midnight directory for Base, previous market IDs, configured desks and market creation events since the fork. Each maturity is checked separately against Midnight on the fork.

Reading the manifest triggers a background refresh at most once per ten minutes after success. The gateway serves the last snapshot while refreshing and retries after one minute on failure. The refresh only reads the chain.

Faucet eligibility comes from the fork’s markets. The gateway deduplicates tokens by address, excludes mgNOTEs and checks token metadata and balance reads. Nonstandard token storage may prevent Anvil from setting a balance. Only the gateway calls the private Anvil methods. The configured demo treasury account owns the sample desk and is used for fixture setup only. Keep the existing volume and refresh the manifest with `docker compose exec -T gateway node seed.mjs --refresh-only` when upgrading an older deployment without a fork block.

Publish the gateway and web client together. The web client refreshes the manifest every two minutes and when demo settings open. The browser submits the selected manifest address as `tokenAddress`. A symbol alone cannot identify a token.

## Server Commands

```bash
cp .env.example .env
docker compose up -d --build
chmod +x seed-demo-sandbox.sh reset-demo.sh
./seed-demo-sandbox.sh
```
