import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Modal } from '../../../components/ui/Modal'
import type { useMakerWizard } from '../../../hooks/useMakerWizard'
import { shortAddress } from '../../../lib/curve'

function AddressRow({ label, value }: { label: string; value: string }) {
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setExpanded(true)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 text-left text-sm hover:text-accent">
          <span className="break-words">{label}</span>
          <code className="text-xs">{shortAddress(value)}</code>
        </button>
        <button type="button" aria-label={copied ? 'Copied' : `Copy ${label}`} onClick={copy}
          className="grid size-10 shrink-0 place-items-center text-ink-secondary hover:text-ink">
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>
      {expanded && <code className="block select-all break-all bg-canvas p-3 text-xs leading-5">{value}</code>}
    </div>
  )
}

export function MarketDetails({ wizard }: { wizard: ReturnType<typeof useMakerWizard> }) {
  const [open, setOpen] = useState(false)
  const market = wizard.marketInfo
  if (!market) return null
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
        className="text-[13px] text-ink-secondary hover:text-ink">
        Market details
      </button>
      <Modal open={open} onOpenChange={setOpen} title="Market details">
        <div className="max-h-[60dvh] overflow-y-auto px-1">
          <AddressRow label="Market ID" value={market.marketId} />
          {wizard.resolvedNote && <AddressRow label="mgNOTE" value={wizard.resolvedNote} />}
          <AddressRow label={market.loanToken.symbol} value={market.loanToken.address} />
          {market.collaterals.map(({ token, oracle }) => (
            <div key={token.address}>
              <AddressRow label={token.symbol} value={token.address} />
              <AddressRow label={`${token.symbol} oracle`} value={oracle} />
            </div>
          ))}
        </div>
      </Modal>
    </>
  )
}
