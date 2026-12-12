import { useState, type Dispatch, type SetStateAction } from 'react'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import type { useMakerDeskOps } from '../../../hooks/useMakerDeskOps'
import { formatTokenAmount, shortAddress } from '../../../lib/curve'
import type { DeskSnapshot } from '../../../lib/desks'

type UnwindConfirm =
  | { kind: 'pause' }
  | { kind: 'burn'; shares: string }
  | { kind: 'withdraw'; colIdx: number; amount: string; symbol: string }
  | null

export function DeskUnwindTab({
  snap,
  ops,
  withdrawColIndex,
  setWithdrawColIndex,
}: {
  snap: DeskSnapshot
  ops: ReturnType<typeof useMakerDeskOps>
  withdrawColIndex: number
  setWithdrawColIndex: Dispatch<SetStateAction<number>>
}) {
  const [burnShares, setBurnShares] = useState('')
  const [repayAmount, setRepayAmount] = useState('')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [pendingConfirm, setPendingConfirm] = useState<UnwindConfirm>(null)

  const withdrawSymbol =
    snap.collateralOptions[withdrawColIndex]?.token.symbol ?? snap.collateralToken.symbol

  const siblingNote =
    ops.siblingDesks.length > 0
      ? `${ops.siblingDesks.length} sibling desk(s) share this Midnight position and remain affected by debt/collateral changes.`
      : undefined

  return (
    <>
      <div className="space-y-6">
        {!ops.isMakerOwner && (
          <p className="border border-hairline bg-canvas p-4 text-[13px] text-ink-muted">
            Connect the desk owner’s wallet ({shortAddress(snap.maker)}) to pause or unwind.
          </p>
        )}

        <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-[14px] font-medium text-ink">1. Stop quoting</p>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              This clears the desk’s Aqua budgets. Outstanding debt still needs repayment.
            </p>
          </div>
          <button
            type="button"
            disabled={!ops.isMakerOwner || ops.busy || (!snap.desk.active && !snap.desk.registered)}
            onClick={() => setPendingConfirm({ kind: 'pause' })}
            className="swiss-btn-secondary px-4 py-2 text-[13px] disabled:opacity-45"
          >
            {!snap.desk.active && !snap.desk.registered ? 'Paused' : 'Stop quoting'}
          </button>
        </div>

        <div className="space-y-4 border-b border-hairline pb-5">
          <div>
            <p className="text-[14px] font-medium text-ink">2. Settle shared debt</p>
            <p className="mt-0.5 text-[12px] text-ink-muted tabular-nums">
              Held notes:{' '}
              {formatTokenAmount(snap.budgets.makerWalletNotes, snap.noteToken.decimals, 4)}{' '}
              {snap.noteToken.symbol} · Shared debt:{' '}
              {formatTokenAmount(snap.makerPosition.debt, snap.loanToken.decimals, 4)}{' '}
              {snap.loanToken.symbol}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="unwind-burn-shares" className="block text-[12px] text-ink-muted">
                Burn {snap.noteToken.symbol} to cancel debt
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="unwind-burn-shares"
                  type="text"
                  value={burnShares}
                  onChange={(e) => setBurnShares(e.target.value)}
                  placeholder="0.00"
                  className="h-10 min-w-0 flex-1 border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
                />
                <button
                  type="button"
                  disabled={
                    !ops.isMakerOwner ||
                    ops.busy ||
                    snap.budgets.makerWalletNotes === 0n ||
                    burnShares.trim() === ''
                  }
                  onClick={() => setPendingConfirm({ kind: 'burn', shares: burnShares })}
                  className="swiss-btn-primary px-4 text-[12px] disabled:opacity-45"
                >
                  Burn
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="unwind-repay-debt" className="block text-[12px] text-ink-muted">
                Repay {snap.loanToken.symbol} debt directly
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="unwind-repay-debt"
                  type="text"
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  placeholder="0.00"
                  className="h-10 min-w-0 flex-1 border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
                />
                <button
                  type="button"
                  disabled={!ops.isMakerOwner || ops.busy || snap.makerPosition.debt === 0n}
                  onClick={() => void ops.repaySharedDebt(repayAmount)}
                  className="swiss-btn-secondary px-4 text-[12px] disabled:opacity-45"
                >
                  Repay
                </button>
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[14px] font-medium text-ink">3. Withdraw collateral</p>
              <p className="mt-0.5 text-[12px] text-ink-muted tabular-nums">
                Posted:{' '}
                {formatTokenAmount(
                  snap.makerPosition.allCollaterals[withdrawColIndex] ??
                    snap.makerPosition.postedCollateral,
                  snap.collateralOptions[withdrawColIndex]?.token.decimals ??
                    snap.collateralToken.decimals,
                  4,
                )}{' '}
                {withdrawSymbol}
              </p>
            </div>

            {snap.collateralOptions.length > 1 && (
              <select
                aria-label="Collateral asset to withdraw"
                value={withdrawColIndex}
                onChange={(e) => setWithdrawColIndex(Number(e.target.value))}
                className="h-9 border border-hairline bg-canvas px-2.5 text-[12px] text-ink"
              >
                {snap.collateralOptions.map((opt) => (
                  <option key={opt.index} value={opt.index}>
                    {opt.token.symbol}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="mt-3 flex gap-2">
            <input
              id="unwind-withdraw-coll"
              type="text"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              placeholder="0.00"
              className="h-10 min-w-0 flex-1 border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
            <button
              type="button"
              disabled={!ops.isMakerOwner || ops.busy || withdrawAmount.trim() === ''}
              onClick={() =>
                setPendingConfirm({
                  kind: 'withdraw',
                  colIdx: withdrawColIndex,
                  amount: withdrawAmount,
                  symbol: withdrawSymbol,
                })
              }
              className="swiss-btn-secondary px-4 text-[12px] disabled:opacity-45"
            >
              Withdraw
            </button>
          </div>
        </div>
      </div>

      <ConfirmActionDialog
        open={pendingConfirm?.kind === 'pause'}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        tone="warning"
        title="Stop quoting on this desk?"
        description="Deactivate the desk and clear its Aqua budgets. This does not repay debt or release collateral."
        rows={[
          { label: 'Desk hook', value: shortAddress(snap.hookAddress) },
          {
            label: 'Cash / Note budgets',
            value: `${formatTokenAmount(snap.budgets.cashBudget, snap.loanToken.decimals, 2)} / ${formatTokenAmount(snap.budgets.noteBudget, snap.noteToken.decimals, 2)}`,
          },
        ]}
        confirmLabel="Pause & dock"
        busy={ops.busy}
        onConfirm={() => {
          setPendingConfirm(null)
          void ops.pauseAndDock()
        }}
      />

      <ConfirmActionDialog
        open={pendingConfirm?.kind === 'burn'}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        tone="danger"
        title={`Burn ${snap.noteToken.symbol} to cancel debt?`}
        description="Burns held notes via note.burnToRepay() against your shared Midnight debt position."
        rows={
          pendingConfirm?.kind === 'burn'
            ? [
                { label: 'Burn shares', value: `${pendingConfirm.shares} ${snap.noteToken.symbol}` },
                {
                  label: 'Shared debt',
                  value: `${formatTokenAmount(snap.makerPosition.debt, snap.loanToken.decimals, 4)} ${snap.loanToken.symbol}`,
                },
              ]
            : undefined
        }
        warningNote={siblingNote}
        confirmLabel="Burn & cancel debt"
        busy={ops.busy}
        onConfirm={() => {
          if (pendingConfirm?.kind !== 'burn') return
          const shares = pendingConfirm.shares
          setPendingConfirm(null)
          void ops.burnNotesToCancelDebt(shares)
        }}
      />

      <ConfirmActionDialog
        open={pendingConfirm?.kind === 'withdraw'}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null)
        }}
        tone="danger"
        title={`Withdraw ${pendingConfirm?.kind === 'withdraw' ? pendingConfirm.symbol : ''} collateral?`}
        description="Withdraws collateral from your shared Morpho Midnight maker position."
        rows={
          pendingConfirm?.kind === 'withdraw'
            ? [
                { label: 'Withdraw', value: `${pendingConfirm.amount} ${pendingConfirm.symbol}` },
                {
                  label: 'Active shared debt',
                  value: `${formatTokenAmount(snap.makerPosition.debt, snap.loanToken.decimals, 4)} ${snap.loanToken.symbol}`,
                },
              ]
            : undefined
        }
        warningNote={
          snap.makerPosition.debt > 0n
            ? `Shared debt (${formatTokenAmount(snap.makerPosition.debt, snap.loanToken.decimals, 2)} ${snap.loanToken.symbol}) remains open. Withdrawing collateral can tighten LTV${siblingNote ? ' across sibling desks.' : '.'}`
            : siblingNote
        }
        confirmLabel="Withdraw collateral"
        busy={ops.busy}
        onConfirm={() => {
          if (pendingConfirm?.kind !== 'withdraw') return
          const { colIdx, amount } = pendingConfirm
          setPendingConfirm(null)
          void ops.withdrawSharedCollateral(colIdx, amount)
        }}
      />
    </>
  )
}
