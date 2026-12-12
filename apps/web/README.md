# Moonglade web

React, TypeScript, Vite, RainbowKit, wagmi and viem power the market directory, trade ticket, Portfolio and maker dashboard.

## Local testing

From the repository root, use Node.js 24, pnpm and Foundry (Anvil and cast).

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open [the local markets page](http://localhost:5173/markets). The same UI has two environments.

| Environment | Network | Wallet |
| --- | --- | --- |
| **Demo** | A local Anvil fork of Base at block 54,118,782, signing chain ID 31337 | Select **Try with demo wallet** to create a wallet funded by the local faucet. |
| **Base Mainnet** | Live Base, chain ID 8453 | Connect your own wallet to sign transactions using real assets. |

A fresh browser session opens in Demo. The environment selector explains the destination before switching. You can also open [Demo](http://localhost:5173/markets?env=demo) and [Base Mainnet](http://localhost:5173/markets?env=mainnet) in separate tabs. Browser refreshes preserve the running demo chain. Stopping and restarting the launcher creates a fresh fork and seeds its desks and matured note again.

The launcher runs Vite, Anvil and the demo gateway on loopback. Set `BASE_RPC_URL` to use a different Base archive provider for Anvil. Set `VITE_BASE_RPC_URL` for mainnet browser reads. The archive provider URL stays with the launcher. For custom ports, set `MOONGLADE_WEB_PORT` (5173), `MOONGLADE_RPC_PORT` (8545) and `VITE_LOCAL_DEMO_GATEWAY_PORT` (8787).

## Production build

```bash
pnpm --filter @moonglade/web check
pnpm build:web
```

Optional public settings are listed in `.env.example`. Vercel uses root `apps/web`, preset Vite, build `pnpm build`, output `dist` and branch `dev` for the development site. SPA routing is configured in `vercel.json`.

The directory reads Aqua strategy events and validates candidates against the pinned hook runtime and current onchain state. Indexing advances in bounded block ranges and reports its coverage. Users can also import a hook or note address. Transaction hooks are in `src/hooks`, network configuration and contract reads in `src/lib`, and token artwork in `public/tokens`.

[Dependency and font notices](THIRD_PARTY_NOTICES.md)
