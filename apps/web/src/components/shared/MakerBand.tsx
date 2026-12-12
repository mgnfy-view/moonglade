import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { MAKER_PILLARS } from '../../content/landing'

export function MakerBand() {
  return (
    <section
      id="makers"
      data-landing-section="makers"
      aria-labelledby="makers-heading"
      className="flex flex-col border-t border-maker-border bg-maker-band px-[var(--page-gutter)] py-20 text-maker-ink"
    >
      <div className="mx-auto w-full max-w-[var(--container-max)]">
        <div className="mb-12 grid grid-cols-1 items-end gap-8 md:grid-cols-2">
          <h2
            id="makers-heading"
            className="text-[clamp(32px,3.8vw,52px)] font-medium leading-[1.08]"
          >
            Run a lending desk from your wallet.
          </h2>
          <div>
            <p className="mb-5 text-[16px] leading-[1.65] text-maker-muted">
              Choose a market and maturity. Set your curve, budgets, and risk limits. The desk uses those terms to quote loans and buy back notes.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href="/maker/new?env=demo"
                className="inline-flex min-h-[44px] items-center gap-2.5 border border-maker-border px-4 py-2 text-[13px] font-medium text-maker-ink transition-colors hover:border-lavender hover:bg-maker-surface"
              >
                <span>Launch a demo desk</span>
                <ArrowRight size={15} aria-hidden="true" />
              </a>
              <Link
                to="/docs/contracts"
                className="inline-flex min-h-[44px] items-center gap-2 px-2 text-[13px] text-maker-ink hover:underline"
              >
                Explore the contracts <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link
                to="/docs/whitepaper"
                className="inline-flex min-h-[44px] items-center gap-2.5 border border-maker-border px-4 py-2 text-[13px] font-medium text-maker-ink transition-colors hover:border-lavender hover:bg-maker-surface"
              >
                <span>Whitepaper</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 border-t border-l border-maker-border md:grid-cols-3">
          {MAKER_PILLARS.map((pillar) => (
            <article
              key={pillar.title}
              className="border-r border-b border-maker-border px-6 py-7"
            >
              <h3 className="mb-2.5 text-[19px] font-medium">{pillar.title}</h3>
              <p className="text-sm leading-[1.65] text-maker-muted">{pillar.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
