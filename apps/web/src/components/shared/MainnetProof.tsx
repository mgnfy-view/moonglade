import { Link } from 'react-router-dom'

export function MainnetProof() {
  return (
    <section aria-labelledby="proof-heading" className="border-y border-hairline bg-surface py-10 md:py-14">
      <div className="page-frame grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-12">
        <div>
          <h2 id="proof-heading" className="text-3xl font-medium tracking-tight text-ink">Tested on Base mainnet.</h2>
          <p className="mt-3 text-xs text-ink-muted">ETHGlobal Mumbai 2026 · Second place, 1inch Aqua track</p>
        </div>
        <div>
          <p className="max-w-[48ch] text-sm leading-relaxed text-ink-secondary">
            In the mainnet demo, a lender bought notes and sold them back before maturity. A borrower used the same desk to borrow USDC against WETH.
          </p>
          <Link to="/docs/mainnet-proof" className="text-link mt-3 inline-flex min-h-11 items-center">View the mainnet walkthrough →</Link>
        </div>
      </div>
    </section>
  )
}
