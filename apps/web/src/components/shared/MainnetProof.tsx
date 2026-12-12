import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'

const fills = [
  { label: 'Lend', amount: '0.100000 USDC supplied', hash: '0x4ad8fb40fe0fb439ffc71360c97f15d7b32900dbc0ce503af89c6fbe49604e5f' },
  { label: 'Exit early', amount: '0.099386 USDC received', hash: '0x2b99035044ec4fc310d1ea9c10abc245e84a8d14a0e4a6f03467499d1fd9110d' },
  { label: 'Borrow', amount: '0.100000 USDC borrowed', hash: '0x8b8689edca1edcfb10f2a7d359b7b093f9c65f2e23d2964438b68f15f84a5110' },
] as const

export function MainnetProof() {
  return (
    <section aria-labelledby="proof-heading" className="border-y border-hairline bg-surface px-[var(--page-gutter)] py-10 md:py-14">
      <div className="mx-auto grid max-w-[var(--container-max)] gap-8 lg:grid-cols-2 lg:gap-12">
        <div>
          <h2 id="proof-heading" className="text-3xl font-medium tracking-tight text-ink">One desk. Three trades on Base.</h2>
          <p className="mt-3 max-w-[48ch] text-sm leading-relaxed text-ink-secondary">
            In the mainnet demo, the lender sold their notes 135 seconds after lending. The same desk also filled a borrower’s order.
          </p>
          <Link to="/docs/mainnet-proof" className="text-link mt-3 inline-flex min-h-11 items-center">Read the transaction record →</Link>
        </div>
        <div>
          <ul className="border-t border-hairline-strong">
            {fills.map(fill => (
              <li key={fill.hash} className="border-b border-hairline">
                <a href={`https://basescan.org/tx/${fill.hash}`} target="_blank" rel="noreferrer"
                  aria-label={`${fill.label}: ${fill.amount}. View receipt on Basescan`}
                  className="flex min-h-12 items-center gap-3 text-sm text-ink hover:text-accent">
                  <span className="font-medium">{fill.label}</span>
                  <span className="ml-auto text-ink-secondary tabular-nums">{fill.amount}</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-muted">ETHGlobal Mumbai 2026 · Second place, 1inch Aqua track</p>
        </div>
      </div>
    </section>
  )
}
