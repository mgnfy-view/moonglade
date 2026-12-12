import { DeskField } from './DeskField'
import { Picker } from '../../../components/ui/Picker'
import { useState } from 'react'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import type { useMakerWizard } from '../../../hooks/useMakerWizard'
import { useInfiniteQuery } from '@tanstack/react-query'
import { getRuntimeEnvironment } from '../../../lib/environment'
import { discoverMarkets } from '../marketDirectory'
import { WAD } from '../../../lib/contracts'
import { formatDateUtc, shortAddress } from '../../../lib/curve'

export function StepMarketPricing({
  wizard,
  loanSymbol,
  onContinue,
}: {
  wizard: ReturnType<typeof useMakerWizard>
  loanSymbol: string
  onContinue: () => void
}) {
  const directory = useInfiniteQuery({
    queryKey: [getRuntimeEnvironment().scopeKey, 'midnight-markets'],
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) => discoverMarkets(signal, pageParam),
    getNextPageParam: page => page.next,
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  })
  const markets = [...new Map(directory.data?.pages.flatMap(page =>
    page.markets.map(m => [m.marketId, m] as const))).values()]
  const [customMarketMode, setCustomMarketMode] = useState(false)
  const fixed = wizard.busy || wizard.pendingDeployment || !!wizard.hookAddress
  const [advancedOpen, setAdvancedOpen] = useState(false)

  const previewAprDisplay =
    wizard.previewRate !== undefined
      ? `${((Number(wizard.previewRate) / Number(WAD)) * 100).toFixed(2)}%`
      : wizard.previewLoading
        ? 'Calculating…'
        : '—'

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="wizard-market-select" className="text-[13px] font-medium text-ink-secondary">
            Midnight market
          </label>
          <button
            type="button"
            onClick={() => {
              if (customMarketMode && !markets.some(m => m.marketId.toLowerCase() === wizard.marketId.toLowerCase())) {
                wizard.setMarketId(markets[0].marketId)
              }
              setCustomMarketMode(!customMarketMode)
            }}
            disabled={fixed || (customMarketMode && !markets.length)}
            className="text-[12px] text-accent hover:underline"
          >
            {customMarketMode ? 'Choose known market' : 'Enter market ID'}
          </button>
        </div>

        {customMarketMode ? (
          <input
            id="wizard-market-select"
            disabled={fixed}
            type="text"
            value={wizard.marketId}
            onChange={(e) => wizard.setMarketId(e.target.value)}
            placeholder="0x..."
            className="mt-2 h-[50px] w-full border border-hairline bg-canvas px-3 font-mono text-[12px] text-ink outline-none focus:border-ink"
          />
        ) : (
          <Picker id="wizard-market-select" label="Midnight market"
            disabled={fixed} value={wizard.marketId.toLowerCase()}
            onChange={wizard.setMarketId}
            className="mt-2 min-h-[50px] w-full border border-hairline bg-canvas px-3 text-[13px]"
            placeholder={directory.isLoading ? 'Finding markets…' : `Selected market · ${shortAddress(wizard.marketId)}`}
            options={markets.map(m => ({
              value: m.marketId.toLowerCase(), tokens: m.tokens,
              label: markets.some(other => other !== m && other.label === m.label)
                ? `${m.label} · ${shortAddress(m.marketId)}` : m.label,
            }))} />
        )}

        {!customMarketMode && directory.hasNextPage && (
          <button type="button" className="mt-2 text-xs text-link" disabled={directory.isFetching}
            onClick={() => void directory.fetchNextPage()}>
            {directory.isFetchingNextPage ? 'Finding markets…' : 'Load more markets'}
          </button>
        )}
        {(directory.isError || directory.data?.pages.some(page => !page.complete)) && (
          <p className="mt-2 text-xs text-ink-secondary">
            Some markets couldn’t be loaded. <button type="button" className="text-link" onClick={() => void (directory.isFetchNextPageError ? directory.fetchNextPage() : directory.refetch())}>Retry</button>
          </p>
        )}
        {wizard.marketInfo?.ineligibleReason ? (
          <p role="alert" className="mt-2 text-sm text-danger">{wizard.marketInfo.ineligibleReason}</p>
        ) : wizard.marketLoading ? (
          <p className="mt-2 text-[12px] text-ink-muted">Reading Midnight market…</p>
        ) : wizard.marketError ? (
          <p className="mt-2 text-[12px] text-[var(--color-danger)]">{wizard.marketError}</p>
        ) : wizard.marketInfo && (customMarketMode || !markets.some(m => m.marketId.toLowerCase() === wizard.marketId.toLowerCase())) ? (
          <p className="mt-2 text-sm text-ink-secondary">
            {wizard.marketInfo.loanToken.symbol} · {wizard.marketInfo.collaterals.map(c => c.token.symbol).join('/')} ·{' '}
            {formatDateUtc(Number(wizard.marketInfo.market.maturity))}
          </p>
        ) : null}
        {wizard.marketInfo?.eligible && !wizard.resolvedNote && (
          <button
            type="button"
            disabled={wizard.busy || !wizard.isConnected || wizard.isWrongChain}
            onClick={() => void wizard.createCanonicalNote()}
            className="mt-3 text-sm font-medium text-accent hover:underline disabled:opacity-45"
          >
            Deploy canonical note →
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 min-[460px]:grid-cols-2">
        <DeskField id="wizard-vloan" label="Cash budget" unit={loanSymbol}
          value={wizard.virtualLoan} onChange={wizard.setVirtualLoan} />
        <DeskField id="wizard-vnote" label="Note budget" unit="mgNOTE"
          value={wizard.virtualNote} onChange={wizard.setVirtualNote} />
        <DeskField id="wizard-fee-bps" label="Maker fee" unit="bps" inputMode="numeric"
          value={wizard.feeBps} onChange={wizard.setFeeBps} />
        <div>
          <p className="text-[13px] font-medium text-ink-secondary">Starting APR</p>
          <p className="mt-2 flex min-h-[50px] items-center text-xl font-medium tabular-nums">
            {wizard.previewError ? 'Unavailable' : previewAprDisplay}
          </p>
        </div>
      </div>

      <CollapsibleSection open={advancedOpen} onOpenChange={setAdvancedOpen} label="Advanced settings">
        <div className="mt-4 grid grid-cols-1 gap-5 min-[460px]:grid-cols-2">
          <DeskField id="wizard-sensitivity" label="YieldSpace sensitivity"
            value={wizard.sensitivity} onChange={wizard.setSensitivity} />
          <DeskField id="wizard-rate-floor" label="Minimum rate" unit="%"
            value={wizard.rateFloorPct} onChange={wizard.setRateFloorPct} />
        </div>
      </CollapsibleSection>

      {wizard.parsedCurve.error && (
        <p className="text-[12px] text-[var(--color-danger)]">{wizard.parsedCurve.error}</p>
      )}

      <div className="flex">
        <button
          type="button"
          disabled={!wizard.marketInfo?.eligible || !wizard.resolvedNote || Boolean(wizard.parsedCurve.error)}
          onClick={onContinue}
          className="swiss-btn-primary w-full disabled:opacity-45"
        >
          Set limits <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  )
}
