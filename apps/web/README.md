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
| **Demo** | A local Anvil fork of Base at block 54,118,782, signing chain ID 31337 | Select **Try with demo wallet** to choose a token and amount for your wallet. |
| **Base Mainnet** | Live Base, chain ID 8453 | Connect your own wallet to sign transactions using real assets. |

A fresh browser session opens in Demo. The environment selector explains the destination before switching. You can also open [Demo](http://localhost:5173/swap?env=demo) and [Base Mainnet](http://localhost:5173/swap?env=mainnet) in separate tabs. Browser refreshes preserve the running demo chain. Stopping and restarting the launcher creates a fresh fork and seeds its desks and matured note again.

The launcher runs Vite and Anvil on loopback. Vite serves the filtered gateway at `/__demo` on the same origin. Set `BASE_RPC_URL` to use a different Base archive provider for Anvil. Set `VITE_BASE_RPC_URL` for mainnet browser reads. The archive provider URL stays with the launcher. For custom ports, set `MOONGLADE_WEB_PORT` (5173) and `MOONGLADE_RPC_PORT` (8545).

## Production build

```bash
pnpm --filter @moonglade/web check
pnpm build:web
```

Optional public settings are listed in `.env.example`. Vercel uses root `apps/web`, preset Vite, build `pnpm build`, output `dist` and branch `dev` for the development site. SPA routing is configured in `vercel.json`.

The directory reads Aqua strategy events and validates candidates against the pinned hook runtime and current onchain state. Indexing advances in bounded block ranges and reports its coverage. Users can also import a hook or note address. Transaction hooks are in `src/hooks`, network configuration and contract reads in `src/lib`, and original token artwork in `public/tokens`. Additional Base logos are stored by contract address in `src/assets/tokens`. These come from the [CoinGecko Base token list](https://tokens.coingecko.com/base/all.json) and Morpho’s [savUSD](https://cdn.morpho.org/assets/logos/savusd.svg) and [sUSN](https://cdn.morpho.org/assets/logos/susn.svg) assets.

[Dependency and font notices](THIRD_PARTY_NOTICES.md)


### Market discovery

The local launcher seeds four USDC markets with WETH or cbBTC collateral and two maturities. Two desks quote the longer USDC/WETH market. When the fork can supply EURC, the launcher adds two EURC markets backed by WETH. The faucet discovers loan tokens and collateral from Midnight when seeding the fork. The faucet sets demo balances directly on Anvil, independently of the sample maker’s inventory. Tokens with unusual balance storage may be unsupported. The available list depends on the fork snapshot and the market index. Swap shows loan tokens with open desks. Exit early uses the loan token to identify the payout asset and the market for the notes being sold.

On Base, the maker directory reads candidate IDs from Morpho and checks market parameters on Midnight. Known markets and manual ID entry remain available if the index is unreachable. Swap only offers markets with discovered desks. Quotes are compared within a market and note contract. Changing desks requires an explicit selection.
