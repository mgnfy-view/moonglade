import { useState } from 'react'
import { Link } from 'react-router-dom'
import { isAddress, type Address } from 'viem'
import { TxStepper } from '../../../components/shared/TxStepper'
import { WalletSlot } from '../../../components/shared/WalletSlot'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import type { useMakerWizard } from '../../../hooks/useMakerWizard'
import { CONTRACTS } from '../../../lib/contracts'
import { formatTokenAmount, shortAddress } from '../../../lib/curve'

export function StepDeployLaunch({
  wizard,
  loanSymbol,
  collSymbol,
  onBack,
}: {
  wizard: ReturnType<typeof useMakerWizard>
  loanSymbol: string
  collSymbol: string
  onBack: () => void
}) {
  const [attachHookInput, setAttachHookInput] = useState('')
  const [attachHookOpen, setAttachHookOpen] = useState(false)
  const [confirmDeployOpen, setConfirmDeployOpen] = useState(false)

  function handleAttachHook() {
    const trimmed = attachHookInput.trim()
    if (!isAddress(trimmed)) return
    wizard.setHookAddress(trimmed as Address)
    setAttachHookInput('')
    setAttachHookOpen(false)
  }

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-4 border-b border-hairline pb-5 text-[13px] sm:grid-cols-3">
        <div>
          <dt className="text-ink-muted">Cash / Note budget</dt>
          <dd className="mt-1 font-medium text-ink tabular-nums">
            {wizard.virtualLoan} {loanSymbol} / {wizard.virtualNote}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Max debt</dt>
          <dd className="mt-1 font-medium text-ink tabular-nums">
            {wizard.maxDebt} {loanSymbol}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Max collateral</dt>
          <dd className="mt-1 font-medium text-ink tabular-nums">
            {wizard.maxCollateral} {collSymbol}
          </dd>
        </div>
      </dl>

      {!wizard.isConnected ? (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[13px] text-ink-muted">Connect maker wallet to deploy.</span>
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
      ) : !wizard.hookAddress ? (
        <div className="space-y-4">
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
                ? 'Deploying hook…'
                : '1. Deploy desk hook contract'}
          </button>

          <div>
            <button
              type="button"
              onClick={() => setAttachHookOpen((prev) => !prev)}
              className="text-[12px] text-ink-muted hover:text-ink hover:underline"
            >
              Already deployed a hook? Attach existing address
            </button>
            {attachHookOpen && (
              <div className="mt-2 flex gap-2">
                <input
                  id="wizard-attach-hook"
                  type="text"
                  value={attachHookInput}
                  onChange={(e) => setAttachHookInput(e.target.value)}
                  placeholder="0x..."
                  className="h-9 flex-1 border border-hairline bg-canvas px-2.5 font-mono text-[12px] text-ink outline-none focus:border-ink"
                />
                <button
                  type="button"
                  onClick={handleAttachHook}
                  className="swiss-btn-secondary px-3 text-[12px]"
                >
                  Attach
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-ink-muted">Desk hook deployed</span>
            <span className="font-mono text-ink">{shortAddress(wizard.hookAddress)}</span>
          </div>

          {wizard.setupChecklist.length > 0 && (
            <TxStepper title="Onchain authorization & launch" steps={wizard.setupChecklist} />
          )}

          {wizard.snap?.desk.open ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
              <span className="text-[13px] font-medium text-ink">
                Desk is configured and live on Aqua.
              </span>
              <Link
                to={`/maker/desks/${wizard.hookAddress}`}
                className="swiss-btn-primary px-5 py-2 text-[13px]"
              >
                Open desk console →
              </Link>
            </div>
          ) : (
            <button
              type="button"
              disabled={wizard.busy}
              onClick={() => void wizard.runRemainingSetupSteps()}
              className="swiss-btn-primary h-11 w-full text-[14px] disabled:opacity-45"
            >
              {wizard.busy ? 'Executing setup steps…' : 'Authorize, configure & ship desk'}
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

      <div className="flex items-center justify-between border-t border-hairline pt-4">
        <button
          type="button"
          onClick={onBack}
          className="swiss-btn-secondary px-4 py-2 text-[13px]"
        >
          ← Back
        </button>
        {wizard.snap && (
          <span className="text-[12px] text-ink-muted tabular-nums">
            Wallet balance:{' '}
            {formatTokenAmount(wizard.snap.budgets.makerWalletCash, wizard.snap.loanToken.decimals, 2)}{' '}
            {loanSymbol}
          </span>
        )}
      </div>

      {wizard.address && wizard.resolvedNote && (
        <ConfirmActionDialog
          open={confirmDeployOpen}
          onOpenChange={setConfirmDeployOpen}
          title="Deploy MoongladeDeskHook?"
          description="Confirm immutable constructor parameters before sending contract creation."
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
