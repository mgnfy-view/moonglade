# Architecture & deployments

Moonglade lets lenders and borrowers trade directly with a market maker. Each side can lock in a fixed rate without waiting for the other to place a matching order.

## How a trade settles

**Pricing.** A market maker uses 1inch Aqua to quote several maturities from one wallet. The price depends on your trade size, the time left until maturity, the maker’s inventory and the fee.

**Settlement.** Once approvals and collateral are in place, the Moonglade router uses SwapVM to settle the trade in one swap. Lenders receive credit notes (mgNOTE). Borrowers receive funds and owe a fixed amount on Morpho Midnight, which tracks debt, collateral and repayments.

**Early exit.** A lender can sell a note to a market maker. The buyer takes over the right to collect repayment. The borrower’s debt, collateral and due date stay the same.

## Risks and limitations

**The contracts are unaudited.** Use the demo to explore Moonglade without risking real funds.

- **Lenders** need a buyer to exit early. Trading closes 24 hours before maturity. Late repayments can delay redemption, and credit losses can reduce the payout.
- **Borrowers** can face liquidation if their collateral loses value, even when the interest rate is fixed.
- **Market makers** can be left holding notes or debt when trades on one side outweigh the other. Funding costs and losses can exceed fees.

## Base mainnet deployment

The desk below uses **USDC** for loans and **WETH** for collateral on Base (chain ID 8453). This market matures on **25 December 2026 at 15:00 UTC** and has an **86% liquidation threshold**.

Select a contract to view its full address and activity on BaseScan.

| Contract | Role |
| --- | --- |
| [Router](https://basescan.org/address/0x0E55412F919a61B95070cE1D8afdA366910A4806) | Executes swaps |
| [Credit note (mgNOTE)](https://basescan.org/address/0x1c98484DD2F116219fE919af98A7DC1568f1c7b1) | Represents a share of this market’s credit |
| [Maker desk](https://basescan.org/address/0x4c448fB2E4966d653F5A70Bb1eDd58EF926Cac1b) | Manages the maker’s notes, debt and collateral |
| [YieldSpace curve](https://basescan.org/address/0xE266e34d51b43684429B6081E8E522eD1D3fDafc) | Calculates trade prices |
| [Note factory](https://basescan.org/address/0xD44e3f86096F7e9B9ee143c688D9b77f2D884911) | Creates one credit note contract per market |
| [Note ratifier](https://basescan.org/address/0x03F4b7cC154C52f19C4218efb55358Cf9B20A852) | Checks which offers the note contract can authorize |

Check [Markets](/markets?env=mainnet) for available quotes.
