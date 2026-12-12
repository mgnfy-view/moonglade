import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { MAKER_PILLARS } from '../../content/landing'

export function MakerBand() {
  return (
    <section
      id="makers"
      data-landing-section="makers"
      aria-labelledby="makers-heading"
      className="flex flex-col border-t border-hairline py-20 text-ink"
    >
      <div className="page-frame">
        <div className="mb-12 grid grid-cols-1 items-end gap-8 md:grid-cols-2">
          <h2
            id="makers-heading"
            className="text-[clamp(32px,3.8vw,52px)] font-medium leading-[1.08]"
          >
            Make a two-way market from your wallet.
          </h2>
          <div>
            <p className="mb-5 text-[16px] leading-[1.65] text-ink-secondary">
              Choose a maturity, set your prices and limits, and let lenders and borrowers trade with your desk. Its quotes adjust as inventory changes and maturity approaches.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href="/maker/new?env=demo"
                className="inline-flex min-h-[44px] items-center gap-2.5 border border-hairline px-4 py-2 text-[13px] font-medium text-ink transition-colors hover:border-accent hover:bg-surface"
              >
                <span>Launch a demo desk</span>
                <ArrowRight size={15} aria-hidden="true" />
              </a>
              <Link
                to="/docs/contracts"
                className="inline-flex min-h-[44px] items-center gap-2 px-2 text-[13px] text-ink hover:underline"
              >
                Explore the contracts <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link
                to="/docs/whitepaper"
                className="inline-flex min-h-[44px] items-center gap-2.5 border border-hairline px-4 py-2 text-[13px] font-medium text-ink transition-colors hover:border-accent hover:bg-surface"
              >
                <span>Whitepaper</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 border-t border-l border-hairline md:grid-cols-3">
          {MAKER_PILLARS.map((pillar) => (
            <article
              key={pillar.title}
              className="border-r border-b border-hairline px-6 py-7"
            >
              <h3 className="mb-2.5 text-[19px] font-medium">{pillar.title}</h3>
              <p className="text-sm leading-[1.65] text-ink-secondary">{pillar.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
