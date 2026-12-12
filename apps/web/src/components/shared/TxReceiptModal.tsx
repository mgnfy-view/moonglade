import { Link } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowUpRight, CheckCircle2, X } from 'lucide-react'
import { getRuntimeEnvironment } from '../../lib/environment'
import { LOCAL_FORK, explorerTxUrl } from '../../lib/contracts'

export interface ReceiptSummaryRow {
  label: string
  value: string
}

export interface ReceiptPayload {
  title: string
  subtitle?: string
  hash: string
  rows?: readonly ReceiptSummaryRow[]
}

export function TxReceiptModal({
  receipt,
  onDismiss,
  showPortfolio = false,
}: {
  showPortfolio?: boolean
  receipt: ReceiptPayload | null
  onDismiss: () => void
}) {
  return (
    <Dialog.Root open={receipt !== null} onOpenChange={(open) => !open && onDismiss()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#050129]/60 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby="receipt-modal-desc"
          className="fixed top-1/2 left-1/2 z-50 max-h-[90svh] overflow-y-auto w-[min(440px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-sm)] border border-hairline-strong bg-canvas p-6 text-ink shadow-xl"
        >
          <div className="flex items-start justify-between gap-4">
            <CheckCircle2 size={34} strokeWidth={1.6} className="text-accent" aria-hidden="true" />
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close receipt"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-xs)] border border-hairline text-ink-secondary hover:border-accent hover:text-ink"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Title className="mt-4 text-xl font-medium text-ink">
            {receipt?.title ?? 'Transaction confirmed'}
          </Dialog.Title>
          <p id="receipt-modal-desc" className="mt-1 text-sm text-ink-secondary">
            {getRuntimeEnvironment().label} · {receipt?.subtitle ?? 'Transaction confirmed.'}
          </p>

          {receipt?.rows && receipt.rows.length > 0 && (
            <dl className="mt-5 divide-y divide-hairline border border-hairline bg-surface px-4">
              {receipt.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 py-2.5 text-sm"
                >
                  <dt className="text-ink-secondary">{row.label}</dt>
                  <dd className="text-right font-medium text-ink tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {receipt && (
            <div className="mt-6 flex flex-col gap-2.5">
              {LOCAL_FORK ? <code className="break-all text-xs">{receipt.hash}</code> : <a
                href={explorerTxUrl(receipt.hash)}
                target="_blank"
                rel="noreferrer"
                className="swiss-btn-primary w-full"
              >
                <span>View transaction</span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>}
              {showPortfolio && (
                <Link to="/portfolio" onClick={onDismiss} className="swiss-btn-primary w-full">
                  View positions →
                </Link>
              )}
              <button type="button" onClick={onDismiss} className="swiss-btn-secondary w-full">
                <span>Done</span>
              </button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
