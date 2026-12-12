import { DeskField } from './DeskField'
import { Picker } from '../../../components/ui/Picker'
import { useState } from 'react'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import type { useMakerWizard } from '../../../hooks/useMakerWizard'
import { WAD } from '../../../lib/contracts'

export function StepRiskCollateral({
  wizard,
  loanSymbol,
  collSymbol,
  onContinue,
}: {
  wizard: ReturnType<typeof useMakerWizard>
  loanSymbol: string
  collSymbol: string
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
          <label htmlFor="wizard-collateral-index" className="block text-[13px] font-medium text-ink-secondary">
            Collateral asset
          </label>
          <Picker id="wizard-collateral-index" label="Collateral" value={String(wizard.collateralIndex)}
            className="mt-2 w-full min-h-[50px] border border-hairline bg-canvas px-3 text-[13px]"
            onChange={value => wizard.setCollateralIndex(Number(value))}
            options={wizard.marketInfo.collaterals.map(opt => ({ value: String(opt.index),
              tokens: [opt.token.address], label: `${opt.token.symbol} · Max LTV ${((Number(opt.lltv) / Number(WAD)) * 100).toFixed(0)}%` }))} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 min-[460px]:grid-cols-2">
        <DeskField id="wizard-max-debt" label="Max debt" unit={loanSymbol}
          value={wizard.maxDebt} onChange={wizard.setMaxDebt} />
        <DeskField id="wizard-max-coll" label="Max collateral" unit={collSymbol}
          value={wizard.maxCollateral} onChange={wizard.setMaxCollateral} />
        <DeskField id="wizard-util-pct" label="Target utilization" unit="%"
          value={wizard.targetUtilizationPct} onChange={wizard.setTargetUtilizationPct} />
        <p className="self-center text-[13px] leading-relaxed text-ink-secondary min-[460px]:mt-6">
          Debt and collateral limits are shared across your desks in this market.
        </p>
      </div>

      <CollapsibleSection open={advancedOpen} onOpenChange={setAdvancedOpen} label="Advanced settings">
        <div className="mt-4 grid grid-cols-1 gap-5 min-[460px]:grid-cols-2">
          <DeskField id="wizard-max-mint-front" label="Max upfront mint" unit={loanSymbol}
            value={wizard.maxMintFront} onChange={wizard.setMaxMintFront} />
          <DeskField id="wizard-max-burn-cost" label="Max burn cost" unit={loanSymbol}
            value={wizard.maxBurnCost} onChange={wizard.setMaxBurnCost} />
          <div className="col-span-full flex flex-col gap-3 text-[13px] text-ink">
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
              Allow unlimited token spending
            </label>
          </div>
        </div>
      </CollapsibleSection>

      {wizard.parsedRisk.error && (
        <p className="text-[12px] text-[var(--color-danger)]">{wizard.parsedRisk.error}</p>
      )}

      <div>
        <button
          type="button"
          disabled={Boolean(wizard.parsedRisk.error)}
          onClick={onContinue}
          className="swiss-btn-primary w-full disabled:opacity-45"
        >
          Review desk <span aria-hidden="true">→</span>
        </button>
      </div>

      <ConfirmActionDialog
        open={confirmUnlimitedOpen}
        onOpenChange={setConfirmUnlimitedOpen}
        tone="warning"
        title="Grant unlimited token allowances?"
        description="This gives the contract unlimited token spending permissions. Your desk’s configured limits do not cap this allowance."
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
