import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { AlertTriangle, ShieldCheck } from 'lucide-react'

export interface ConfirmSummaryRow {
  label: string
  value: string
}

export interface ConfirmActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  tone?: 'default' | 'warning' | 'danger'
  rows?: readonly ConfirmSummaryRow[]
  warningNote?: string
  confirmLabel: string
  cancelLabel?: string
  busy?: boolean
  onConfirm: () => void | Promise<void>
}

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  tone = 'default',
  rows,
  warningNote,
  confirmLabel,
  cancelLabel = 'Cancel',
  busy = false,
  onConfirm,
}: ConfirmActionDialogProps) {
  const isRisky = tone === 'warning' || tone === 'danger'

  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[115] bg-ink/40 backdrop-blur-[2px]" />
        <AlertDialog.Content className="fixed left-1/2 top-1/2 z-[120] w-[calc(100%-2rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 border border-hairline-strong bg-canvas p-6 text-ink shadow-2xl">
          <div className="flex items-start gap-3.5 border-b border-hairline pb-4">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border ${
                tone === 'danger'
                  ? 'border-danger/40 bg-danger/10 text-danger'
                  : tone === 'warning'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-hairline bg-surface text-accent'
              }`}
            >
              {isRisky ? (
                <AlertTriangle className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
              )}
            </div>
            <div>
              <AlertDialog.Title className="text-[18px] font-medium tracking-tight text-ink">
                {title}
              </AlertDialog.Title>
              <AlertDialog.Description className="mt-1 text-[13px] leading-[1.5] text-ink-secondary">
                {description}
              </AlertDialog.Description>
            </div>
          </div>

          {rows && rows.length > 0 && (
            <dl className="mt-4 divide-y divide-hairline border border-hairline bg-surface px-4">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 py-2.5 text-[13px]"
                >
                  <dt className="text-ink-muted">{row.label}</dt>
                  <dd className="text-right font-medium text-ink tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {warningNote && (
            <p
              className={`mt-4 border px-3.5 py-2.5 text-[12px] leading-[1.5] ${
                tone === 'danger'
                  ? 'border-danger/40 bg-danger/10 text-danger'
                  : 'border-amber-500/35 bg-amber-500/10 text-ink'
              }`}
            >
              {warningNote}
            </p>
          )}

          <div className="mt-6 flex flex-wrap justify-end gap-2.5">
            <AlertDialog.Cancel asChild>
              <button
                type="button"
                disabled={busy}
                className="swiss-btn-secondary min-h-[40px] px-4 py-2 text-[13px]"
              >
                {cancelLabel}
              </button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onConfirm()}
                className={
                  tone === 'danger'
                    ? 'inline-flex min-h-[40px] items-center justify-center border border-danger bg-danger px-5 py-2 text-[13px] font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-45'
                    : 'swiss-btn-primary min-h-[40px] px-5 py-2 text-[13px]'
                }
              >
                {busy ? 'Processing…' : confirmLabel}
              </button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
