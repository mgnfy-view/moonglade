import { useState } from 'react'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import { CONTRACTS, explorerAddressUrl, WAD } from '../../../lib/contracts'
import { formatTokenAmount, shortAddress } from '../../../lib/curve'
import type { DeskSnapshot } from '../../../lib/desks'

export function DeskOverviewTab({ snap }: { snap: DeskSnapshot }) {
  const [contractsOpen, setContractsOpen] = useState(false)

  return (
    <div className="space-y-6">
      <dl className="grid gap-x-8 gap-y-4 text-[13px] sm:grid-cols-2">
        <div className="flex justify-between border-b border-hairline pb-2.5">
          <dt className="text-ink-muted">Fixed rate</dt>
          <dd className="font-medium text-ink tabular-nums">
            {snap.desk.rate > 0 ? `${snap.desk.rate.toFixed(2)}% APR` : '—'}
          </dd>
        </div>
        <div className="flex justify-between border-b border-hairline pb-2.5">
          <dt className="text-ink-muted">Swap fee</dt>
          <dd className="font-medium text-ink tabular-nums">
            {(snap.desk.feeBps / 100).toFixed(2)}%
          </dd>
        </div>
        <div className="flex justify-between border-b border-hairline pb-2.5">
          <dt className="text-ink-muted">Curve model</dt>
          <dd className="font-medium text-ink">{snap.curveName}</dd>
        </div>
        <div className="flex justify-between border-b border-hairline pb-2.5">
          <dt className="text-ink-muted">Max LTV</dt>
          <dd className="font-medium text-ink tabular-nums">
            {((Number(snap.lltv) / Number(WAD)) * 100).toFixed(0)}%
          </dd>
        </div>
        <div className="flex justify-between border-b border-hairline pb-2.5">
          <dt className="text-ink-muted">Max debt cap</dt>
          <dd className="font-medium text-ink tabular-nums">
            {formatTokenAmount(snap.riskConfig.maxDebt, snap.loanToken.decimals, 2)}{' '}
            {snap.loanToken.symbol}
          </dd>
        </div>
        <div className="flex justify-between border-b border-hairline pb-2.5">
          <dt className="text-ink-muted">Auto-burn notes</dt>
          <dd className="font-medium text-ink">
            {snap.riskConfig.autoBurn ? 'Enabled' : 'Disabled'}
          </dd>
        </div>
      </dl>

      <CollapsibleSection
        open={contractsOpen}
        onOpenChange={setContractsOpen}
        label="Contracts & permissions"
      >
        <div className="mt-3 space-y-2 border-t border-hairline pt-3 text-[12px] text-ink-muted">
          <div className="flex justify-between">
            <span>Desk hook</span>
            <a
              href={explorerAddressUrl(snap.hookAddress)}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-link"
            >
              {shortAddress(snap.hookAddress)} ↗
            </a>
          </div>
          <div className="flex justify-between">
            <span>Canonical mgNOTE</span>
            <a
              href={explorerAddressUrl(snap.noteAddress)}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-link"
            >
              {shortAddress(snap.noteAddress)} ↗
            </a>
          </div>
          <div className="flex justify-between">
            <span>Aqua router</span>
            <a
              href={explorerAddressUrl(CONTRACTS.aqua)}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-link"
            >
              {shortAddress(CONTRACTS.aqua)} ↗
            </a>
          </div>
          <div className="flex justify-between">
            <span>Midnight authorizations</span>
            <span className="text-ink">
              Hook: {snap.makerPosition.allowances.hookAuthorized ? 'Yes' : 'No'} · Ratifier:{' '}
              {snap.makerPosition.allowances.ratifierAuthorized ? 'Yes' : 'No'}
            </span>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  )
}
