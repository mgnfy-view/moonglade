export const APP_NAV_ITEMS = [
  { label: 'Swap', to: '/swap' },
  { label: 'Portfolio', to: '/portfolio' },
  { label: 'Make markets', to: '/maker' },
] as const

export const DOCS_LINK = { label: 'Docs', to: '/docs' } as const

export const HERO_COPY = {
  headlinePrimary: 'Lend or borrow at a fixed rate,',
  headlineSecondary: 'instantly.',
  description:
    'Choose a term, see your rate and trade in one swap. A market maker takes the other side, so you don’t have to wait for a matching order.',
  primaryCta: 'Try the demo',
  primaryTo: '/swap?env=demo',
  secondaryCta: 'Swap on Base',
  secondaryTo: '/swap?env=mainnet',
} as const

// Illustrative cash flows. The early sale uses a hypothetical bid before maturity.
export const FLOW_SPECS = [
  {
    id: 'lend',
    label: 'Lend',
    title: 'Lend now. Collect fixed interest at maturity.',
    summary: 'You receive credit notes called mgNOTE. At maturity, redeem them for your principal and interest as borrowers repay.',
    from: 'You lend today',
    to: 'At maturity',
    amounts: [98, 100],
    outcome: 'You earn 2 USDC in interest over the loan term.',
    route: '/swap?mode=lend',
    ctaLabel: 'Compare lending rates',
  },
  {
    id: 'borrow',
    label: 'Borrow',
    title: 'Know what you’ll owe.',
    summary: 'Post collateral and set a borrowing limit. The swap sends USDC to you and records the debt in your Morpho Midnight account.',
    from: 'You receive today',
    to: 'You owe at maturity',
    amounts: [97, 100],
    outcome: 'Borrowing costs 3 USDC over the term. Your collateral can be liquidated.',
    route: '/swap?mode=borrow',
    ctaLabel: 'Compare borrowing rates',
  },
  {
    id: 'exit',
    label: 'Exit early',
    title: 'Sell your note for cash.',
    summary: 'Check what a maker will pay for your note. You can sell while there’s liquidity, until trading closes 24 hours before maturity.',
    from: 'You originally lent',
    to: 'You receive if you sell',
    amounts: [98, 99.5],
    outcome: 'At this price, you earn 1.5 USDC without waiting for maturity. Your return depends on the sale price.',
    route: '/swap?mode=sell',
    ctaLabel: 'Check a sale price',
  },
] as const

export const FAQ_ITEMS = [
  {
    question: 'How can I lend, borrow or exit early without waiting for a match?',
    answer: 'Market makers quote both sides of the market. When there’s enough liquidity, you can accept a quote instantly. After setup, one swap lets you lend, borrow or sell your notes before maturity.',
  },
  {
    question: 'Will my interest rate change if market rates move?',
    answer: 'No. Your rate locks in when you trade. Changes in market rates won’t affect the amount due at maturity.',
  },
  {
    question: 'What if I need my money back early?',
    answer: 'You can sell your credit notes at the current market price while there’s enough liquidity. Trading closes 24 hours before maturity.',
  },
  {
    question: 'Can I repay my loan early?',
    answer: 'Yes. You can buy credit notes for your loan’s market, then use them in a separate transaction to reduce or clear your debt. Depending on the price, this can cost less than repaying at maturity.',
  },
  {
    question: 'What happens if borrowers don’t repay?',
    answer: 'Borrowers’ collateral can be sold to cover unpaid debt. Lenders may have to wait to redeem their notes or receive less than expected if the proceeds fall short.',
  },
  {
    question: 'Can I get liquidated even with a fixed rate?',
    answer: 'Yes. If your collateral falls too far in value, your position can be liquidated. You can reduce that risk by adding collateral or paying down your debt.',
  },
  {
    question: 'How do market makers earn yield?',
    answer: 'Market makers earn fees when users lend, borrow or sell notes early. The example above also assumes makers lend idle USDC on Aave for additional yield.',
  },
] as const
