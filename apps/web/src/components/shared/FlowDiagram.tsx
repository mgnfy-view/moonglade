import type { FLOW_SPECS } from '../../content/landing'

export function FlowDiagram({ flow }: { flow: (typeof FLOW_SPECS)[number]['id'] }) {
  const input = flow === 'lend' ? 'usdc' : flow === 'borrow' ? 'weth' : 'mgnote'
  const output = flow === 'lend' ? 'mgnote' : 'usdc'
  return (
    <svg viewBox="0 0 144 48" width="144" height="48" aria-hidden="true" className="mb-5 text-accent">
      <image href={`/tokens/${input}-128.png`} x="6" y="6" width="36" height="36" />
      {flow === 'borrow' && (
        <path d="M2 31v14h44V31" fill="none" stroke="currentColor" strokeWidth="2" />
      )}
      <path d="M54 24h35m-8-8 8 8-8 8" fill="none" stroke="currentColor" strokeWidth="2" />
      <image href={`/tokens/${output}-128.png`} x="102" y="6" width="36" height="36" />
    </svg>
  )
}
