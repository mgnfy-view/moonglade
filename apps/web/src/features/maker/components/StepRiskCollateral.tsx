import { useState } from 'react'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import type { useMakerWizard } from '../../../hooks/useMakerWizard'
import { WAD } from '../../../lib/contracts'

export function StepRiskCollateral({
  wizard,
  loanSymbol,
  collSymbol,
  onBack,
  onContinue,
}: {
  wizard: ReturnType<typeof useMakerWizard>
  loanSymbol: string
  collSymbol: string
  onBack: () => void
  onContinue: () => void
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [confirmUnlimitedOpen, setConfirmUnlimitedOpen] = useState(false)

  function handleUnlimitedToggle(checked: boolean) {
    if (checked) {
      setConfirmUnlimitedOpen(true)
      return
    }
    wizard.setUseUnlimitedAllowances(false)
  }

  return (
    <div className="space-y-6">
      {wizard.marketInfo && wizard.marketInfo.collaterals.length > 0 && (
        <div>
          <label htmlFor="wizard-collateral-index" className="block text-[12px] text-ink-muted">
            Collateral asset
          </label>
          <select
            id="wizard-collateral-index"
            value={wizard.collateralIndex}
            onChange={(e) => wizard.setCollateralIndex(Number(e.target.value))}
            className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink"
          >
            {wizard.marketInfo.collaterals.map((opt) => (
              <option key={opt.index} value={opt.index}>
                {opt.token.symbol} (Max LTV {((Number(opt.lltv) / Number(WAD)) * 100).toFixed(0)}%)
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="wizard-max-debt" className="block text-[12px] text-ink-muted">
            Max shared debt ({loanSymbol})
          </label>
          <input
            id="wizard-max-debt"
            type="text"
            inputMode="decimal"
            value={wizard.maxDebt}
            onChange={(e) => wizard.setMaxDebt(e.target.value)}
            className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[14px] text-ink outline-none focus:border-ink tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="wizard-max-coll" className="block text-[12px] text-ink-muted">
            Max collateral ({collSymbol})
          </label>
          <input
            id="wizard-max-coll"
            type="text"
            inputMode="decimal"
            value={wizard.maxCollateral}
            onChange={(e) => wizard.setMaxCollateral(e.target.value)}
            className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[14px] text-ink outline-none focus:border-ink tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="wizard-util-pct" className="block text-[12px] text-ink-muted">
            Target utilization (%)
          </label>
          <input
            id="wizard-util-pct"
            type="text"
            inputMode="decimal"
            value={wizard.targetUtilizationPct}
            onChange={(e) => wizard.setTargetUtilizationPct(e.target.value)}
            className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[14px] text-ink outline-none focus:border-ink tabular-nums"
          />
        </div>
      </div>

      <CollapsibleSection
        open={advancedOpen}
        onOpenChange={setAdvancedOpen}
        label="Advanced guardrails & allowances"
      >
        <div className="mt-3 space-y-4 border-t border-hairline pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="wizard-max-mint-front" className="block text-[12px] text-ink-muted">
                Max upfront mint ({loanSymbol})
              </label>
              <input
                id="wizard-max-mint-front"
                type="text"
                inputMode="decimal"
                value={wizard.maxMintFront}
                onChange={(e) => wizard.setMaxMintFront(e.target.value)}
                className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="wizard-max-burn-cost" className="block text-[12px] text-ink-muted">
                Max burn cost ({loanSymbol})
              </label>
              <input
                id="wizard-max-burn-cost"
                type="text"
                inputMode="decimal"
                value={wizard.maxBurnCost}
                onChange={(e) => wizard.setMaxBurnCost(e.target.value)}
                className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 text-[12px] text-ink">
            <label className="flex items-center gap-2">
              <input
                id="wizard-auto-burn"
                type="checkbox"
                checked={wizard.autoBurn}
                onChange={(e) => wizard.setAutoBurn(e.target.checked)}
                className="h-3.5 w-3.5 accent-ink"
              />
              Auto-burn returned notes to settle debt
            </label>
            <label className="flex items-center gap-2">
              <input
                id="wizard-unlimited-allowances"
                type="checkbox"
                checked={wizard.useUnlimitedAllowances}
                onChange={(e) => handleUnlimitedToggle(e.target.checked)}
                className="h-3.5 w-3.5 accent-ink"
              />
              Use unlimited approvals instead of per-desk bounded caps
            </label>
          </div>
        </div>
      </CollapsibleSection>

      {wizard.parsedRisk.error && (
        <p className="text-[12px] text-[var(--color-danger)]">{wizard.parsedRisk.error}</p>
      )}

      <div className="flex items-center justify-between border-t border-hairline pt-5">
        <button
          type="button"
          onClick={onBack}
          className="swiss-btn-secondary px-4 py-2 text-[13px]"
        >
          ← Back
        </button>
        <button
          type="button"
          disabled={Boolean(wizard.parsedRisk.error)}
          onClick={onContinue}
          className="swiss-btn-primary px-6 py-2.5 text-[13px] disabled:opacity-45"
        >
          Continue to Deploy & Launch →
        </button>
      </div>

      <ConfirmActionDialog
        open={confirmUnlimitedOpen}
        onOpenChange={setConfirmUnlimitedOpen}
        tone="warning"
        title="Grant unlimited token allowances?"
        description="Instead of bounded per-desk caps derived from your risk configuration, approvals will grant MAX_UINT256 spending limits."
        rows={[
          { label: 'Scope', value: 'Aqua, Desk Hook & Midnight' },
          { label: 'Tokens', value: `${loanSymbol}, mgNOTE, ${collSymbol}` },
        ]}
        warningNote="Bounded allowances limit exposure if a strategy contract is misconfigured. Prefer bounded allowances unless re-shipping frequently."
        confirmLabel="Enable unlimited allowances"
        onConfirm={() => {
          wizard.setUseUnlimitedAllowances(true)
          setConfirmUnlimitedOpen(false)
        }}
      />
    </div>
  )
}
