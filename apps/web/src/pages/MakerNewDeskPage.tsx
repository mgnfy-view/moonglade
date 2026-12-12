import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { TxReceiptModal } from '../components/shared/TxReceiptModal'
import { StepDeployLaunch } from '../features/maker/components/StepDeployLaunch'
import { StepMarketPricing } from '../features/maker/components/StepMarketPricing'
import { StepRiskCollateral } from '../features/maker/components/StepRiskCollateral'
import { useMakerWizard } from '../hooks/useMakerWizard'
import { shortAddress } from '../lib/curve'

export function MakerNewDeskPage() {
  const [searchParams] = useSearchParams()
  const draftParam = searchParams.get('draft') ?? undefined
  const wizard = useMakerWizard(draftParam)

  const [uiStep, setUiStep] = useState<1 | 2 | 3>(() => (wizard.hookAddress ? 3 : 1))

  const loanSymbol = wizard.marketInfo?.loanToken.symbol ?? 'USDC'
  const selectedCollateral =
    wizard.marketInfo?.collaterals[wizard.collateralIndex] ?? wizard.marketInfo?.collaterals[0]
  const collSymbol = selectedCollateral?.token.symbol ?? 'WETH'

  return (
    <div className="mx-auto max-w-[620px] px-4 py-7 sm:px-6 sm:py-10">
      <div className="mb-6 flex items-center justify-between gap-4">
        <Link
          to="/maker"
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted transition-colors hover:text-ink"
        >
          <span aria-hidden="true">←</span>
          Make markets
        </Link>
        {wizard.resolvedNote && (
          <span className="font-mono text-[11px] text-ink-muted">
            Note {shortAddress(wizard.resolvedNote)}
          </span>
        )}
      </div>

      <h1 className="text-[32px] font-medium leading-[1.1] tracking-[-0.025em] text-ink">
        Create a desk
      </h1>

      <div className="mt-6 border border-hairline bg-surface">
        <nav aria-label="Desk setup steps" className="grid grid-cols-3 border-b border-hairline">
          {(
            [
              { step: 1 as const, label: '1. Pricing' },
              { step: 2 as const, label: '2. Limits' },
              { step: 3 as const, label: '3. Launch' },
            ]
          ).map((item) => {
            const active = uiStep === item.step
            return (
              <button
                key={item.step}
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => setUiStep(item.step)}
                className={`border-b-2 px-3 py-3.5 text-center text-[12px] transition-colors sm:text-[13px] ${
                  active
                    ? 'border-ink font-medium text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </nav>

        <div className="p-5 sm:p-8">
          <p className="mb-5 text-sm leading-relaxed text-ink-secondary">
            {uiStep === 1 ? 'Choose a market and set how much cash and how many notes your desk can quote.' :
              uiStep === 2 ? 'Limit how much debt and collateral your wallet can take on across desks in this market.' :
              'Review your limits before deploying the desk and granting permissions.'}
          </p>
          {uiStep === 1 && (
            <StepMarketPricing
              wizard={wizard}
              loanSymbol={loanSymbol}
              onContinue={() => setUiStep(2)}
            />
          )}
          {uiStep === 2 && (
            <StepRiskCollateral
              wizard={wizard}
              loanSymbol={loanSymbol}
              collSymbol={collSymbol}
              onBack={() => setUiStep(1)}
              onContinue={() => setUiStep(3)}
            />
          )}
          {uiStep === 3 && (
            <StepDeployLaunch
              wizard={wizard}
              loanSymbol={loanSymbol}
              collSymbol={collSymbol}
              onBack={() => setUiStep(2)}
            />
          )}
        </div>
      </div>

      <TxReceiptModal receipt={wizard.receiptModal} onDismiss={wizard.dismissReceipt} />
    </div>
  )
}

export default MakerNewDeskPage
