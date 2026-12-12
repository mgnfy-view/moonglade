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
  headlinePrimary: 'Fixed-rate loans',
  headlineSecondary: 'with a two-way market.',
  description:
    'Get a quote for the amount you want to lend or borrow. A maker’s desk takes the other side on Morpho Midnight. Need cash before maturity? See what a desk will pay for your note.',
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
      'Choose how much USDC to lend and see your rate before you sign. You receive mgNOTE, a transferable claim on the loan’s repayments.',
    route: '/markets?mode=lend',
    ctaLabel: 'Compare lending quotes',
  },
  {
    id: 'borrow',
    label: 'Borrow',
    pathLabel: 'WETH collateral → USDC',
    summary:
      'See how much you’ll owe for the USDC you need. Post WETH, approve your borrowing limit, then take the quote. The debt stays in your own Midnight account.',
    route: '/markets?mode=borrow',
    ctaLabel: 'Compare borrowing quotes',
  },
  {
    id: 'exit',
    label: 'Exit early',
    pathLabel: 'mgNOTE → USDC',
    summary:
      'Choose how many notes to sell and see the USDC you’ll get back. Your sale price depends on the desk’s liquidity. Trading closes 24 hours before maturity.',
    route: '/markets?mode=sell',
    ctaLabel: 'Quote an early exit',
  },
] as const

export const MATURITY_NOTE =
  'Holding to maturity? Redeem directly for your share of repaid credit. You don’t need a buyer.'

export const MAKER_PILLARS: readonly MakerPillar[] = [
  {
    title: 'Earn a fee on each fill',
    body: 'Your desk sells notes to lenders and buys notes from borrowers and exiting holders. You choose the fee on both sides.',
  },
  {
    title: 'Create notes as orders fill',
    body: 'When a lender buys more notes than you hold, the desk can mint the difference against your Midnight position. Returning notes can pay down that debt.',
  },
  {
    title: 'Quote multiple maturities',
    body: 'Give each desk its own budget on 1inch Aqua. Idle assets stay in your wallet and can back quotes across several desks.',
  },
] as const

export const FAQ_ITEMS: readonly FaqEntry[] = [
  {
    question: 'Who takes the other side of my trade?',
    answer:
      'The desk’s maker does. Its pricing curve quotes your amount using the time to maturity and the desk’s inventory. If the desk has capacity, you can take that quote without waiting for someone to post a matching order.',
  },
  {
    question: 'Which markets can a desk quote?',
    answer:
      'The Base demo used USDC loans backed by WETH. Makers can also open desks for other eligible ungated Morpho Midnight markets. Each market has its own loan asset, collateral terms, and maturity.',
  },
  {
    question: 'Why does my quote change with the amount?',
    answer:
      'The displayed marginal rate describes a small trade at the current price. Your execution quote prices the full amount along the curve and accounts for the maker’s fee and Midnight’s rate increments.',
  },
  {
    question: 'What do I receive if I sell early?',
    answer:
      'You receive the desk’s quoted price for your notes, which can be less than you lent. If you hold through maturity, your notes redeem for their share of repaid credit.',
  },
  {
    question: 'What can an app do with mgNOTE?',
    answer:
      'mgNOTE is an ERC-20 share of credit in a specific Midnight market. A wallet or protocol can hold and transfer it, trade it through an open desk, or redeem it for a share of repaid credit after maturity.',
  },
] as const
