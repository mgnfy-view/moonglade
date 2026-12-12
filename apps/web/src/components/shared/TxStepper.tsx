import { Check, ExternalLink, LoaderCircle } from 'lucide-react'
import { LOCAL_FORK, explorerTxUrl } from '../../lib/contracts'
import type { TxStepItem } from '../../lib/tx'

export function TxStepper({
  title = 'Transaction steps',
  steps,
}: {
  title?: string
  steps: readonly TxStepItem[]
}) {
  if (steps.length === 0) return null

  return (
    <div className="rounded-[var(--radius-xs)] border border-hairline bg-canvas p-3.5">
      <div className="mb-2.5 flex items-center justify-between text-[11px] font-medium tracking-[0.06em] text-ink-muted uppercase">
        <span>{title}</span>
        <span className="tabular-nums">
          {steps.filter((s) => s.done).length}/{steps.length} ready
        </span>
      </div>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {steps.map((step, index) => (
          <li
            key={step.id}
            className="flex items-start justify-between gap-3 text-xs leading-snug"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <span
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-medium tabular-nums ${
                  step.done
                    ? 'border-accent bg-accent text-accent-on'
                    : step.active
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-hairline bg-surface text-ink-muted'
                }`}
                aria-hidden="true"
              >
                {step.done ? (
                  <Check size={11} strokeWidth={2.4} />
                ) : step.active ? (
                  <LoaderCircle size={11} className="animate-spin" />
                ) : (
                  index + 1
                )}
              </span>
              <div className="min-w-0">
                <div
                  className={`font-medium ${
                    step.done ? 'text-ink-secondary' : step.active ? 'text-ink' : 'text-ink'
                  }`}
                >
                  {step.label}
                </div>
                {step.detail && (
                  <div className="mt-0.5 text-[11px] text-ink-muted">{step.detail}</div>
                )}
              </div>
            </div>
            {step.txHash && (LOCAL_FORK ? <code title={step.txHash}>{step.txHash.slice(0,10)}</code> :
              <a
                href={explorerTxUrl(step.txHash)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-accent hover:underline"
              >
                <span>Tx</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
