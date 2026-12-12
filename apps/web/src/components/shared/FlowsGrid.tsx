import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/Tabs'
import { FLOW_SPECS } from '../../content/landing'
import { FlowDiagram } from './FlowDiagram'

export function FlowsGrid() {
  const [active, setActive] = useState<string>(FLOW_SPECS[0].id)
  const index = FLOW_SPECS.findIndex(flow => flow.id === active)

  return (
    <section id="flows" data-landing-section="flows" aria-labelledby="flows-heading" className="py-14 md:py-20">
      <div className="page-frame">
        <h2 id="flows-heading" className="sr-only">How Moonglade works</h2>
        <Tabs value={active} onValueChange={setActive}>
          <TabsList aria-label="How it works" className="relative mb-9 grid-cols-3 md:mb-14">
            {FLOW_SPECS.map(flow => (
              <TabsTrigger
                key={flow.id}
                value={flow.id}
                className="flow-tab px-2 pb-5 text-left text-base whitespace-nowrap data-[state=active]:border-transparent! min-[375px]:px-3 sm:px-6 sm:text-xl"
              >
                {flow.label}
              </TabsTrigger>
            ))}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-0.5 bg-ink transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ width: `${100 / FLOW_SPECS.length}%`, transform: `translateX(${index * 100}%)` }}
            />
          </TabsList>
          {/* Stack the panels so the longest example sets the height at each viewport width. */}
          <div className="grid">
            {FLOW_SPECS.map(flow => (
              <TabsContent
                key={flow.id}
                value={flow.id}
                forceMount
                inert={active !== flow.id}
                className="flow-panel grid gap-6 md:grid-cols-2 md:gap-x-16 md:gap-y-3"
              >
                <div>
                  <FlowDiagram flow={flow.id} />
                  <h3 className="landing-title">{flow.title}</h3>
                  <p className="mt-4 max-w-[43ch] leading-relaxed text-ink-secondary">{flow.summary}</p>
                </div>
                <div className="self-center">
                  <dl className="mb-4 grid grid-cols-2 gap-4">
                    {[flow.from, flow.to].map((label, i) => (
                      <div key={label}>
                        <dt className="min-h-10 text-sm text-ink-secondary">{label}</dt>
                        <dd className="flex items-baseline gap-1.5 text-[clamp(32px,9vw,56px)] font-medium leading-none tracking-tight tabular-nums md:text-[clamp(36px,4.5vw,68px)]">
                          {flow.amounts[i]} <span className="text-sm tracking-normal text-ink-secondary sm:text-base lg:text-xl">USDC</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-sm leading-relaxed text-ink-secondary">{flow.outcome}</p>
                </div>
                <Link to={flow.route} className="inline-flex min-h-11 w-fit items-center font-medium underline underline-offset-4">
                  {flow.ctaLabel} →
                </Link>
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </div>
    </section>
  )
}
