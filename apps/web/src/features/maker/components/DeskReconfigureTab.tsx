import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react'
import { steps, type Step } from '../reconfiguration'
import { TxStepper } from '../../../components/shared/TxStepper'
import { WalletSlot } from '../../../components/shared/WalletSlot'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import type { ReconfigureInputs, useMakerDeskOps } from '../../../hooks/useMakerDeskOps'
import { shortAddress } from '../../../lib/curve'
import type { DeskSnapshot } from '../../../lib/desks'

export function DeskReconfigureTab({
  snap,
  ops,
  form: editedForm,
  setForm,
}: {
  snap: DeskSnapshot
  ops: ReturnType<typeof useMakerDeskOps>
  form: ReconfigureInputs
  setForm: Dispatch<SetStateAction<ReconfigureInputs>>
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const [savedAction, setSavedAction] = useState<'discard' | 'wallet-cancelled' | null>(null)
  const saved = ops.reconfiguration
  const form = saved?.inputs ?? editedForm
  const locked = !!saved || ops.busy
  const submitted = saved ? (Object.keys(steps) as Step[]).flatMap(step => {
    const attempt = saved.attempts[step]
    if (!attempt) return []
    return [{
      id: step, label: steps[step], txHash: attempt.hash, done: attempt.status === 'confirmed',
      detail: { confirmed: 'Confirmed', pending: 'Awaiting receipt', failed: 'Failed or replaced' }[attempt.status],
    }]
  }) : []

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setConfirmOpen(true)
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-6">
        {!ops.isConnected ? (
          <div className="flex items-center justify-between border border-hairline bg-canvas p-4">
            <span className="text-[13px] text-ink-muted">
              Connect maker wallet to update strategy.
            </span>
            <WalletSlot primary />
          </div>
        ) : !ops.isMakerOwner ? (
          <p className="border border-hairline bg-canvas p-4 text-[13px] text-ink-muted">
            Connected wallet does not own this desk (maker is {shortAddress(snap.maker)}).
          </p>
        ) : null}

        {saved && (
          <div className="space-y-3">
            <p className="text-[13px] text-ink-secondary">
              {saved.targetHash === snap.strategyHash && snap.desk.active && !snap.desk.registered
                ? 'Configured, awaiting Aqua registration. Resume to ship with the saved budgets.'
                : 'This desk has a saved update. Resume to check the receipts and continue from the current onchain state.'}
            </p>
            {saved.signing && (
              <p className="text-[13px] text-ink-secondary">
                Wallet request without a recorded hash: {steps[saved.signing]}. Check wallet activity before resuming.
              </p>
            )}
            <TxStepper title="Submitted transactions" steps={submitted} />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="manage-fee-bps" className="block text-[12px] text-ink-muted">
              Swap fee (bps)
            </label>
            <input
              disabled={locked}
              id="manage-fee-bps"
              type="text"
              value={form.feeBps}
              onChange={(e) => setForm((f) => ({ ...f, feeBps: e.target.value }))}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="manage-vloan" className="block text-[12px] text-ink-muted">
              Cash budget ({snap.loanToken.symbol})
            </label>
            <input
              disabled={locked}
              id="manage-vloan"
              type="text"
              value={form.virtualLoan}
              onChange={(e) => setForm((f) => ({ ...f, virtualLoan: e.target.value }))}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="manage-vnote" className="block text-[12px] text-ink-muted">
              Note budget ({snap.noteToken.symbol})
            </label>
            <input
              disabled={locked}
              id="manage-vnote"
              type="text"
              value={form.virtualNote}
              onChange={(e) => setForm((f) => ({ ...f, virtualNote: e.target.value }))}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="manage-max-debt" className="block text-[12px] text-ink-muted">
              Max shared debt ({snap.loanToken.symbol})
            </label>
            <input
              disabled={locked}
              id="manage-max-debt"
              type="text"
              value={form.maxDebt}
              onChange={(e) => setForm((f) => ({ ...f, maxDebt: e.target.value }))}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="manage-max-coll" className="block text-[12px] text-ink-muted">
              Max collateral ({snap.collateralToken.symbol})
            </label>
            <input
              disabled={locked}
              id="manage-max-coll"
              type="text"
              value={form.maxCollateral}
              onChange={(e) => setForm((f) => ({ ...f, maxCollateral: e.target.value }))}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="manage-util-pct" className="block text-[12px] text-ink-muted">
              Target utilization (%)
            </label>
            <input
              disabled={locked}
              id="manage-util-pct"
              type="text"
              value={form.targetUtilizationPct}
              onChange={(e) => setForm((f) => ({ ...f, targetUtilizationPct: e.target.value }))}
              className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
          </div>
        </div>

        <CollapsibleSection
          open={advancedOpen}
          onOpenChange={setAdvancedOpen}
          label="Advanced curve & mint limits"
        >
          <div className="mt-3 space-y-4 border-t border-hairline pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="manage-sensitivity" className="block text-[12px] text-ink-muted">
                  Sensitivity
                </label>
                <input
                  disabled={locked}
                  id="manage-sensitivity"
                  type="text"
                  value={form.sensitivity}
                  onChange={(e) => setForm((f) => ({ ...f, sensitivity: e.target.value }))}
                  className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="manage-rate-floor" className="block text-[12px] text-ink-muted">
                  Rate floor (%)
                </label>
                <input
                  disabled={locked}
                  id="manage-rate-floor"
                  type="text"
                  value={form.rateFloorPct}
                  onChange={(e) => setForm((f) => ({ ...f, rateFloorPct: e.target.value }))}
                  className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="manage-max-mint-front" className="block text-[12px] text-ink-muted">
                  Max mint front ({snap.loanToken.symbol})
                </label>
                <input
                  disabled={locked}
                  id="manage-max-mint-front"
                  type="text"
                  value={form.maxMintFront}
                  onChange={(e) => setForm((f) => ({ ...f, maxMintFront: e.target.value }))}
                  className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="manage-max-burn-cost" className="block text-[12px] text-ink-muted">
                  Max burn cost ({snap.loanToken.symbol})
                </label>
                <input
                  disabled={locked}
                  id="manage-max-burn-cost"
                  type="text"
                  value={form.maxBurnCost}
                  onChange={(e) => setForm((f) => ({ ...f, maxBurnCost: e.target.value }))}
                  className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-[12px] text-ink">
              <input
                disabled={locked}
                id="manage-auto-burn"
                type="checkbox"
                checked={form.autoBurn}
                onChange={(e) => setForm((f) => ({ ...f, autoBurn: e.target.checked }))}
                className="h-3.5 w-3.5 accent-ink"
              />
              Auto-burn returned notes
            </label>
          </div>
        </CollapsibleSection>

        <button
          type="submit"
          disabled={!ops.isMakerOwner || ops.busy || ops.isWrongChain}
          className="swiss-btn-primary h-11 w-full text-[13px] disabled:opacity-45"
        >
          {ops.busy ? 'Updating desk…' : saved ? 'Resume saved update' : 'Reconfigure & ship strategy'}
        </button>
        {saved && !ops.busy && !Object.values(saved.attempts).some(attempt => attempt.status === 'pending') && (
          <button type="button" className="swiss-btn-secondary h-10 w-full text-[13px]" onClick={() => setSavedAction(saved.signing ? 'wallet-cancelled' : 'discard')}>
            {saved.signing ? 'Record wallet cancellation' : 'Discard saved update'}
          </button>
        )}
      </form>

      <ConfirmActionDialog
        open={savedAction !== null}
        onOpenChange={open => { if (!open) setSavedAction(null) }}
        title={savedAction === 'wallet-cancelled' ? 'Did your wallet cancel the request?' : 'Discard this saved update?'}
        description={savedAction === 'wallet-cancelled'
          ? 'Confirm only if you checked your wallet and the request was cancelled before submission. A pending transaction may still execute.'
          : 'This clears the saved inputs and transaction history from this browser. Confirmed changes to the desk remain on chain.'}
        confirmLabel={savedAction === 'wallet-cancelled' ? 'Wallet cancelled before submission' : 'Discard saved update'}
        onConfirm={() => {
          if (savedAction) void ops.editSavedReconfiguration(savedAction)
          setSavedAction(null)
        }}
      />

      <ConfirmActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        tone="warning"
        title={saved ? 'Resume this desk update?' : 'Reconfigure & re-ship strategy?'}
        description={saved
          ? 'The app checks your submitted transactions and the hook before requesting any remaining wallet signatures.'
          : 'This docks the active Aqua order, updates YieldSpace parameters on the hook, and ships a new strategy hash.'}
        rows={[
          { label: 'Fee', value: `${(Number(form.feeBps) / 100).toFixed(2)}%` },
          { label: 'Cash budget', value: `${form.virtualLoan} ${snap.loanToken.symbol}` },
          { label: 'Note budget', value: `${form.virtualNote} ${snap.noteToken.symbol}` },
          { label: 'Max shared debt', value: `${form.maxDebt} ${snap.loanToken.symbol}` },
        ]}
        warningNote={
          ops.siblingDesks.length > 0
            ? `Note: ${ops.siblingDesks.length} sibling desk(s) share this same Morpho Midnight maker position.`
            : undefined
        }
        confirmLabel={saved ? 'Check & resume' : 'Confirm & re-ship'}
        busy={ops.busy}
        onConfirm={() => {
          setConfirmOpen(false)
          void ops.reconfigureAndShip(form)
        }}
      />
    </>
  )
}
