export interface FlowSpec {
  id: 'lend' | 'borrow' | 'exit'
  label: string
  pathLabel: string
  summary: string
  route: string
  ctaLabel: string
}

export interface MakerPillar {
  title: string
  body: string
}

export interface FaqEntry {
  question: string
  answer: string
}

export const APP_NAV_ITEMS = [
  { label: 'Markets', to: '/markets' },
  { label: 'Portfolio', to: '/portfolio' },
  { label: 'Make markets', to: '/maker' },
  { label: 'Docs', to: '/docs' },
] as const

export const HERO_COPY = {
  headlinePrimary: 'Fixed-rate loans,',
  headlineSecondary: 'one swap away.',
  description:
    'Choose a maturity and see your rate up front. A market maker takes the other side, so you can lend or borrow without waiting for a matching order.',
  primaryCta: 'Try the demo',
  primaryTo: '/markets?env=demo',
  secondaryCta: 'Explore Base markets',
  secondaryTo: '/markets?env=mainnet',
} as const

export const FLOW_SPECS: readonly FlowSpec[] = [
  {
    id: 'lend',
    label: 'Lend',
    pathLabel: 'USDC → mgNOTE',
    summary:
      'Swap USDC for mgNOTE at the quoted rate. The note is yours to transfer, sell, or hold for a share of repayments at maturity.',
    route: '/markets?mode=lend',
    ctaLabel: 'Compare lending quotes',
  },
  {
    id: 'borrow',
    label: 'Borrow',
    pathLabel: 'WETH collateral → USDC',
    summary:
      'Post WETH and approve a borrowing limit. Then review what you’ll owe and take the quote to receive USDC. Your collateral and debt stay in your Midnight account.',
    route: '/markets?mode=borrow',
    ctaLabel: 'Compare borrowing quotes',
  },
  {
    id: 'exit',
    label: 'Exit early',
    pathLabel: 'mgNOTE → USDC',
    summary:
      'Need USDC back sooner? See what a desk will pay for your notes. You can sell while the desk has liquidity. Trading closes 24 hours before maturity.',
    route: '/markets?mode=sell',
    ctaLabel: 'Quote an early exit',
  },
] as const

export const MATURITY_NOTE =
  'Holding to maturity? Redeem your notes for a share of repaid credit without having to find a buyer.'

export const MAKER_PILLARS: readonly MakerPillar[] = [
  {
    title: 'Earn a fee on each fill',
    body: 'Set the fee your desk earns when someone lends, borrows, or sells a note.',
  },
  {
    title: 'Create notes as orders fill',
    body: 'If a lender wants more notes than you hold, your desk can issue the rest against your collateral. Notes that flow back can pay down your debt.',
  },
  {
    title: 'Quote multiple maturities',
    body: 'Give each desk its own budget on 1inch Aqua. Idle assets stay in your wallet and can back quotes across several desks.',
  },
] as const

export const FAQ_ITEMS: readonly FaqEntry[] = [
  {
    question: 'What happens when I take a quote?',
    answer:
      'You swap with a maker’s desk. Its curve prices your full amount using the desk’s inventory and the time left on the loan. Once any required approvals and collateral are in place, the trade settles in one swap.',
  },
  {
    question: 'Which markets can a desk quote?',
    answer:
      'The desk demonstrated on Base used USDC loans backed by WETH. Makers can also open desks for other eligible ungated Morpho Midnight markets. Each market has its own loan asset, collateral terms, and maturity.',
  },
  {
    question: 'Why does my quote change with the amount?',
    answer:
      'The rate shown for a market is the rate for a small trade. Enter your amount to see the rate for your whole swap, including the maker’s fee and rounding to Midnight’s rate increments.',
  },
  {
    question: 'What do I receive if I sell early?',
    answer:
      'You receive the desk’s quoted price for your notes, which can be less than you lent. If you hold through maturity, your notes redeem for their share of repaid credit.',
  },
  {
    question: 'How can wallets and protocols use mgNOTE?',
    answer:
      'mgNOTE is an ERC-20 share of credit in a specific Midnight market. A wallet or protocol can hold and transfer it, trade it through an open desk, or redeem it for a share of repaid credit after maturity.',
  },
] as const
