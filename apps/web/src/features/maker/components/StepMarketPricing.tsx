import { useState } from 'react'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import type { useMakerWizard } from '../../../hooks/useMakerWizard'
import { getActiveKnownMarkets } from '../../../lib/environment'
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
  const markets = getActiveKnownMarkets()
  const [customMarketMode, setCustomMarketMode] = useState(
    () => !markets.some((m) => m.marketId.toLowerCase() === wizard.marketId.toLowerCase()),
  )
  const [advancedOpen, setAdvancedOpen] = useState(false)

  const previewAprDisplay =
    wizard.previewRate !== undefined
      ? `${((Number(wizard.previewRate) / Number(WAD)) * 100).toFixed(2)}% APR`
      : wizard.previewLoading
        ? 'Calculating…'
        : '—'

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="wizard-market-select" className="text-[13px] font-medium text-ink">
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
            disabled={markets.length === 0}
            className="text-[12px] text-accent hover:underline"
          >
            {customMarketMode ? 'Choose known market' : 'Enter market ID'}
          </button>
        </div>

        {customMarketMode ? (
          <input
            id="wizard-market-select"
            type="text"
            value={wizard.marketId}
            onChange={(e) => wizard.setMarketId(e.target.value)}
            placeholder="0x..."
            className="mt-2 h-11 w-full border border-hairline bg-canvas px-3 font-mono text-[12px] text-ink outline-none focus:border-ink"
          />
        ) : (
          <select
            id="wizard-market-select"
            value={wizard.marketId.toLowerCase()}
            onChange={(e) => wizard.setMarketId(e.target.value)}
            className="mt-2 h-11 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink"
          >
            {markets.map((m) => (
              <option key={m.marketId} value={m.marketId.toLowerCase()}>
                {m.label}
              </option>
            ))}
          </select>
        )}

        {wizard.marketLoading ? (
          <p className="mt-2 text-[12px] text-ink-muted">Reading Midnight market…</p>
        ) : wizard.marketError ? (
          <p className="mt-2 text-[12px] text-[var(--color-danger)]">{wizard.marketError}</p>
        ) : wizard.marketInfo ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-muted">
            <span>
              {wizard.marketInfo.loanToken.symbol} ·{' '}
              {wizard.marketInfo.collaterals.map((c) => c.token.symbol).join('/')} · Matures{' '}
              {formatDateUtc(Number(wizard.marketInfo.market.maturity))}
            </span>
            {wizard.resolvedNote ? (
              <span className="text-ink">Note ready ({shortAddress(wizard.resolvedNote)})</span>
            ) : (
              <button
                type="button"
                disabled={wizard.busy || !wizard.isConnected || wizard.isWrongChain}
                onClick={() => void wizard.createCanonicalNote()}
                className="font-medium text-accent hover:underline disabled:opacity-45"
              >
                Deploy canonical note →
              </button>
            )}
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 border-t border-hairline pt-6 sm:grid-cols-3">
        <div>
          <label htmlFor="wizard-fee-bps" className="block text-[12px] text-ink-muted">
            Fee (100 bps = 1%)
          </label>
          <input
            id="wizard-fee-bps"
            type="text"
            inputMode="numeric"
            value={wizard.feeBps}
            onChange={(e) => wizard.setFeeBps(e.target.value)}
            className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[14px] text-ink outline-none focus:border-ink tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="wizard-vloan" className="block text-[12px] text-ink-muted">
            Cash budget ({loanSymbol})
          </label>
          <input
            id="wizard-vloan"
            type="text"
            inputMode="decimal"
            value={wizard.virtualLoan}
            onChange={(e) => wizard.setVirtualLoan(e.target.value)}
            className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[14px] text-ink outline-none focus:border-ink tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="wizard-vnote" className="block text-[12px] text-ink-muted">
            Note budget (mgNOTE)
          </label>
          <input
            id="wizard-vnote"
            type="text"
            inputMode="decimal"
            value={wizard.virtualNote}
            onChange={(e) => wizard.setVirtualNote(e.target.value)}
            className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[14px] text-ink outline-none focus:border-ink tabular-nums"
          />
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-hairline pt-4 text-[13px]">
        <span className="text-ink-muted">Starting rate for a small trade</span>
        <span className="font-medium text-ink tabular-nums">
          {wizard.previewError ? 'Unavailable' : previewAprDisplay}
        </span>
      </div>

      <CollapsibleSection
        open={advancedOpen}
        onOpenChange={setAdvancedOpen}
        label="Advanced curve settings"
      >
        <div className="mt-3 grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2">
          <div>
            <label htmlFor="wizard-sensitivity" className="block text-[12px] text-ink-muted">
              YieldSpace sensitivity
            </label>
            <input
              id="wizard-sensitivity"
              type="text"
              inputMode="decimal"
              value={wizard.sensitivity}
              onChange={(e) => wizard.setSensitivity(e.target.value)}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="wizard-rate-floor" className="block text-[12px] text-ink-muted">
              Minimum rate floor (%)
            </label>
            <input
              id="wizard-rate-floor"
              type="text"
              inputMode="decimal"
              value={wizard.rateFloorPct}
              onChange={(e) => wizard.setRateFloorPct(e.target.value)}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
        </div>
      </CollapsibleSection>

      {wizard.parsedCurve.error && (
        <p className="text-[12px] text-[var(--color-danger)]">{wizard.parsedCurve.error}</p>
      )}

      <div className="flex justify-end border-t border-hairline pt-5">
        <button
          type="button"
          disabled={!wizard.resolvedNote || Boolean(wizard.parsedCurve.error)}
          onClick={onContinue}
          className="swiss-btn-primary px-6 py-2.5 text-[13px] disabled:opacity-45"
        >
          Set limits →
        </button>
      </div>
    </div>
  )
}
