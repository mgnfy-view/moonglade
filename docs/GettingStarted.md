# How Moonglade works

Lenders and borrowers can trade at different times. A market maker runs a desk that quotes both sides of a fixed-rate loan on Morpho Midnight.

## Try a loan

1. [Open the demo](/swap?env=demo) and choose **Try with demo wallet**. Select USDC, enter an amount such as 100 and choose **Get funds**.
2. Choose **Lend**, select a maturity and enter 1 USDC. Review your estimated payout, the fee and the minimum notes you’ll receive.
3. Approve the asset and confirm the swap. Choose **View positions** on the receipt.
4. In Portfolio, try **Exit early** on your new note or **Redeem** it at maturity.

Demo balances can reset. Base mainnet uses your own wallet and real assets.

## What you trade

**Lend.** You buy a note called mgNOTE. It represents a share of repayments in one market. If you pay 98 USDC for a claim on 100 USDC and borrowers repay in full, you earn 2 USDC over the term.

**Borrow.** Post collateral and approve a borrowing limit. In the swap, the desk sells notes on your behalf. It uses your existing notes and credit first. Check your projected debt and repay by maturity.

**Exit early.** Say you paid 98 USDC for your note. If you sell it for 99.5 USDC, you earn 1.5 USDC without waiting for maturity. You can sell while there’s liquidity, until trading closes 24 hours before maturity.

**Redeem.** From maturity, you can exchange notes for your share of available repayments. If cash is short, redeem fewer notes or wait. Credit losses can reduce the final payout.

## Economics and risks

Open [Make markets](/maker) to create a desk and set your pricing and fees. A desk can issue notes against the maker’s collateral and later buy notes to repay its debt. If the second trade never comes, the maker remains exposed. Funding costs and losses can exceed fees.

Borrowers and makers can face liquidation. Check collateral, spending permissions and any remaining debt, even after a failed swap. Read the [risk details](/docs/architecture#risks-and-limitations) and [whitepaper](/docs/whitepaper).

See [Base deployments](/docs/architecture#base-mainnet-deployment) for contract addresses.
