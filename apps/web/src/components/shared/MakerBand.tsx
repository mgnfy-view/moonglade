export function MakerBand() {
  return (
    <section id="makers" data-landing-section="makers" aria-labelledby="makers-heading" className="py-14 md:py-20">
      <div className="page-frame grid gap-6 md:grid-cols-2 md:gap-16">
        <div>
          <h2 id="makers-heading" className="landing-title max-w-[17ch]">Make markets in fixed-rate loans.</h2>
          <p className="mt-4 max-w-[46ch] text-lg leading-relaxed">
            Quote buy and sell prices for credit notes across multiple maturities from one wallet. Earn a fee every time a trader takes your quote.
          </p>
          <a href="/maker/new?env=demo" className="swiss-btn-primary mt-6">Open demo desk →</a>
        </div>
        <div className="self-center md:pt-0 pt-4">
          <p className="text-[clamp(56px,5.9vw,86px)] font-medium leading-none tracking-[-0.025em]">
            12.24% <span className="text-2xl tracking-normal">APY</span>
          </p>
          <p className="mt-4 max-w-[46ch] text-lg leading-relaxed">
            Our model estimates $967 a month on $100,000, with $767 from net trading fees and $200 from lending idle USDC on Aave.
          </p>
          <details className="mt-3 max-w-[52ch] text-sm leading-relaxed text-ink-secondary">
            <summary className="cursor-pointer py-2 font-medium text-ink">See the return breakdown</summary>
            <p>
              <strong>$767 from trading.</strong> A 0.30% fee on $300,000 in monthly volume earns $900 before $108 in protocol fees and $25 in operating costs.
            </p>
            <p className="mt-2">
              <strong>$200 from Aave.</strong> The model assumes you lend an average of $60,000 in idle USDC at 4% APR.
            </p>
            <p className="mt-2">
              The APY assumes monthly reinvestment at the same rate, balanced buying and selling, stable note prices, full repayment and no net funding costs. Makers can lose money.
            </p>
          </details>
        </div>
      </div>
    </section>
  )
}
