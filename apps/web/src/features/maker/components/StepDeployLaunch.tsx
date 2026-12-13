import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TxStepper } from '../../../components/shared/TxStepper'
import { WalletSlot } from '../../../components/shared/WalletSlot'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import type { useMakerWizard } from '../../../hooks/useMakerWizard'
import { CONTRACTS } from '../../../lib/contracts'
import { formatDateUtc, formatTokenAmount, shortAddress } from '../../../lib/curve'

export function StepDeployLaunch({
  wizard,
  loanSymbol,
  collSymbol,
}: {
  wizard: ReturnType<typeof useMakerWizard>
  loanSymbol: string
  collSymbol: string
}) {
  const [confirmDeployOpen, setConfirmDeployOpen] = useState(false)

  const needsNote = wizard.marketInfo?.eligible && !wizard.resolvedNote && !wizard.hookAddress
  const steps = wizard.setupChecklist
  const completed = steps.filter(step => step.done).length
  const active = steps.find(step => step.active)
  const summary = [
    ['Cash budget', `${wizard.virtualLoan} ${loanSymbol}`],
    ['Note budget', `${wizard.virtualNote} mgNOTE`],
    ['Maker fee', `${wizard.feeBps} bps`],
    ['Max debt', `${wizard.maxDebt} ${loanSymbol}`],
    ['Max collateral', `${wizard.maxCollateral} ${collSymbol}`],
    ['Target utilization', `${wizard.targetUtilizationPct}%`],
    ['Token approvals', wizard.useUnlimitedAllowances ? 'Unlimited' : 'Limited'],
  ]

  return (
    <div className="space-y-6">
      {wizard.marketInfo && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-lg font-medium">{loanSymbol} · {collSymbol}</span>
          <span className="text-sm text-ink-secondary">
            Matures {formatDateUtc(Number(wizard.marketInfo.market.maturity))}
          </span>
        </div>
      )}
      <dl className="space-y-3 text-sm tabular-nums">
        {summary.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 [&:nth-child(4)]:pt-3">
            <dt className="shrink-0 text-ink-secondary">{label}</dt>
            <dd className="min-w-0 break-words text-right font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      {needsNote && (
        <div className="space-y-1">
          <h2 className="text-base font-medium text-ink">Deploy the canonical mgNOTE first</h2>
          <p className="text-sm leading-relaxed text-ink-secondary">
            All desks in this market share one credit note. Deploy it once, then deploy your desk.
          </p>
        </div>
      )}

      {!wizard.isConnected ? (
        <div className="flex flex-col gap-3">
          <span className="text-[13px] text-ink-muted">Connect the wallet that will own this desk.</span>
          <WalletSlot primary />
        </div>
      ) : wizard.isWrongChain ? (
        <button
          type="button"
          onClick={() => void wizard.switchToBase()}
          className="swiss-btn-primary h-11 w-full text-[13px]"
        >
          Switch network to Base
        </button>
      ) : needsNote ? (
        <button
          type="button"
          disabled={wizard.busy || wizard.pendingDeployment}
          onClick={() => void wizard.createCanonicalNote()}
          className="swiss-btn-primary w-full disabled:opacity-45"
        >
          {wizard.busy ? 'Deploying canonical mgNOTE…' : 'Deploy canonical mgNOTE'}
          <span aria-hidden="true">→</span>
        </button>
      ) : !wizard.hookAddress ? (
        <button
          type="button"
          disabled={
            wizard.busy ||
            wizard.pendingDeployment ||
            !wizard.resolvedNote ||
            !wizard.marketInfo?.eligible
          }
          onClick={() => setConfirmDeployOpen(true)}
          className="swiss-btn-primary h-11 w-full text-[14px] disabled:opacity-45"
        >
          {wizard.pendingDeployment
            ? 'Recovering deployment receipt…'
            : wizard.busy
              ? 'Deploying desk…'
              : 'Deploy desk'}
        </button>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-ink-muted">Desk hook</span>
            <span className="font-mono text-ink">{shortAddress(wizard.hookAddress)}</span>
          </div>

          {steps.length > 0 && (
            <details className="text-sm text-ink-secondary">
              <summary className="cursor-pointer hover:text-ink">
                Launch steps · {completed} of {steps.length} complete
              </summary>
              <div className="mt-3">
                <TxStepper title="Permissions and launch" steps={steps} />
              </div>
            </details>
          )}

          {wizard.snap?.desk.open ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
              <span className="text-[13px] font-medium text-ink-secondary">
                Desk is configured and live on Aqua.
              </span>
              <Link
                to={`/maker/desks/${wizard.hookAddress}`}
                className="swiss-btn-primary px-5 py-2 text-[13px]"
              >
                Manage desk →
              </Link>
            </div>
          ) : (
            <button
              type="button"
              disabled={wizard.busy}
              onClick={() => void wizard.runRemainingSetupSteps()}
              className="swiss-btn-primary h-11 w-full text-[14px] disabled:opacity-45"
            >
              {wizard.busy ? active?.label ?? 'Launching desk…' : 'Authorize and launch desk'}
            </button>
          )}
        </div>
      )}

      {(wizard.error || wizard.status) && (
        <p
          className={`text-[12px] ${
            wizard.error ? 'text-[var(--color-danger)]' : 'text-ink-muted'
          }`}
        >
          {wizard.error ?? wizard.status}
        </p>
      )}

      {wizard.snap && (
        <p className="text-[13px] text-ink-secondary">
          Wallet balance · {formatTokenAmount(wizard.snap.budgets.makerWalletCash, wizard.snap.loanToken.decimals, 2)} {loanSymbol}
        </p>
      )}

      {wizard.address && wizard.resolvedNote && (
        <ConfirmActionDialog
          open={confirmDeployOpen}
          onOpenChange={setConfirmDeployOpen}
          title="Deploy MoongladeDeskHook?"
          description="Check these settings before deploying. You cannot change them after deployment."
          rows={[
            { label: 'Maker owner', value: shortAddress(wizard.address) },
            { label: 'Canonical note', value: shortAddress(wizard.resolvedNote) },
            { label: 'SwapVM router', value: shortAddress(CONTRACTS.router) },
          ]}
          confirmLabel="Deploy desk hook"
          busy={wizard.busy}
          onConfirm={() => {
            setConfirmDeployOpen(false)
            void wizard.deployDeskHook()
          }}
        />
      )}
    </div>
  )
}
