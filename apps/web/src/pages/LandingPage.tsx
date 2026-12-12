import { ArrowRight } from 'lucide-react'
import { BuiltOnStrip } from '../components/shared/BuiltOnStrip'
import { FaqSection } from '../components/shared/FaqSection'
import { FlowsGrid } from '../components/shared/FlowsGrid'
import { KineticMoonHorizon } from '../components/shared/KineticMoonHorizon'
import { MakerBand } from '../components/shared/MakerBand'
import { HERO_COPY } from '../content/landing'

export default function LandingPage() {
  return (
    <main className="landing-page">
      <section
        id="overview"
        data-landing-section="overview"
        aria-labelledby="hero-heading"
        className="page-frame flex flex-col justify-between pt-8 md:pt-12"
      >
        <div className="grid grid-cols-1 items-center gap-6 pb-8 sm:py-10 md:grid-cols-12 md:gap-12">
          <div className="min-w-0 md:col-span-7">
            <h1
              id="hero-heading"
              className="mb-6 text-[clamp(36px,5.9vw,86px)] font-medium leading-[0.98] tracking-[-0.02em] text-ink"
            >
              <span className="block max-w-[13ch] text-balance">{HERO_COPY.headlinePrimary}</span>{' '}
              <span className="block text-accent">
                {HERO_COPY.headlineSecondary}
              </span>
            </h1>
            <p className="mb-8 max-w-[43ch] text-base leading-[1.6] text-ink-secondary md:text-lg">
              {HERO_COPY.description}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a className="swiss-btn-primary w-full sm:w-auto sm:min-w-[168px]" href={HERO_COPY.primaryTo}>
                <span>{HERO_COPY.primaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </a>
              <a className="swiss-btn-secondary w-full sm:w-auto sm:min-w-[168px]" href={HERO_COPY.secondaryTo}>
                <span>{HERO_COPY.secondaryCta}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[132px] sm:max-w-[230px] md:col-span-5 md:max-w-none">
            <KineticMoonHorizon />
          </div>
        </div>

        <BuiltOnStrip />
      </section>

      <FlowsGrid />
      <MakerBand />
      <FaqSection />
    </main>
  )
}
