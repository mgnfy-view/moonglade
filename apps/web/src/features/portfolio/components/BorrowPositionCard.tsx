import { useState } from 'react'
import { formatUnits } from 'viem'
import { StatusBadge } from '../../../components/shared/StatusBadge'
import { TxReceiptModal } from '../../../components/shared/TxReceiptModal'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import { useBorrowerPosition } from '../../../hooks/useBorrowerPosition'
import { formatDateUtc, formatTokenAmount, shortAddress } from '../../../lib/curve'
import type { NotePositionState } from '../../../lib/desks'

export function BorrowPositionCard({ state, stale }: { state: NotePositionState; stale: boolean }) {
  const borrower = useBorrowerPosition(state)
  const [repayAmount, setRepayAmount] = useState('')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [collateralIndex, setCollateralIndex] = useState(0)
  const [confirmWithdrawOpen, setConfirmWithdrawOpen] = useState(false)

  const activeCollateral = state.collaterals[collateralIndex] ?? state.collaterals[0]
  const postedAmount = state.user.postedCollaterals[collateralIndex] ?? 0n

  function handleWithdrawRequest() {
    if (!activeCollateral || withdrawAmount.trim() === '') return
    setConfirmWithdrawOpen(true)
  }

  return (
    <article className="border border-hairline bg-surface p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-[17px] font-medium text-ink">
              {state.loanToken.symbol} debt · Market {shortAddress(state.marketId)}
            </h3>
            {stale && <StatusBadge label={`Last verified at block ${state.blockNumber}`} tone="warning" />}
            <StatusBadge
              label={state.user.isHealthy ? 'Healthy' : 'At risk'}
              tone={state.user.isHealthy ? 'active' : 'danger'}
            />
          </div>
          <p className="mt-1 text-[12px] text-ink-muted tabular-nums">
            Matures {formatDateUtc(state.maturity)} · Debt:{' '}
            <strong className="font-medium text-ink">
              {formatTokenAmount(state.user.debt, state.loanToken.decimals, 4)}{' '}
              {state.loanToken.symbol}
            </strong>
            {activeCollateral && (
              <>
                {' '}
                · Collateral:{' '}
                <strong className="font-medium text-ink">
                  {formatTokenAmount(postedAmount, activeCollateral.token.decimals, 4)}{' '}
                  {activeCollateral.token.symbol}
                </strong>
              </>
            )}
          </p>
        </div>
      </div>

      <fieldset disabled={stale} className="mt-5 grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2 disabled:opacity-45">
        <div>
          <div className="flex items-center justify-between text-[12px] text-ink-muted">
            <label htmlFor={`repay-${state.marketId}`} className="font-medium text-ink">
              Repay debt
            </label>
            {state.user.debt > 0n && (
              <button
                type="button"
                onClick={() =>
                  setRepayAmount(formatUnits(state.user.debt, state.loanToken.decimals))
                }
                className="text-accent hover:underline"
              >
                Max debt
              </button>
            )}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              id={`repay-${state.marketId}`}
              type="text"
              inputMode="decimal"
              value={repayAmount}
              onChange={(e) => setRepayAmount(e.target.value)}
              placeholder="0.00"
              className="h-10 min-w-0 flex-1 border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
            />
            <button
              type="button"
              disabled={borrower.busy || state.user.debt === 0n}
              onClick={() => void borrower.repayDebt(repayAmount)}
              className="swiss-btn-primary px-4 text-[12px] disabled:opacity-45"
            >
              Repay
            </button>
          </div>
        </div>

        {activeCollateral && (
          <div>
            <div className="flex items-center justify-between text-[12px] text-ink-muted">
              <label htmlFor={`withdraw-${state.marketId}`} className="font-medium text-ink">
                Withdraw {activeCollateral.token.symbol}
              </label>
              <div className="flex items-center gap-2">
                {state.collaterals.length > 1 && (
                  <select
                    aria-label="Collateral asset"
                    value={collateralIndex}
                    onChange={(e) => setCollateralIndex(Number(e.target.value))}
                    className="border border-hairline bg-canvas px-1.5 py-0.5 text-[11px] text-ink"
                  >
                    {state.collaterals.map((opt) => (
                      <option key={opt.index} value={opt.index}>
                        {opt.token.symbol}
                      </option>
                    ))}
                  </select>
                )}
                {postedAmount > 0n && (
                  <button
                    type="button"
                    onClick={() =>
                      setWithdrawAmount(formatUnits(postedAmount, activeCollateral.token.decimals))
                    }
                    className="text-accent hover:underline"
                  >
                    Max
                  </button>
                )}
              </div>
            </div>
            <div className="mt-2 flex gap-2">
              <input
                id={`withdraw-${state.marketId}`}
                type="text"
                inputMode="decimal"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder="0.00"
                className="h-10 min-w-0 flex-1 border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
              />
              <button
                type="button"
                disabled={borrower.busy || postedAmount === 0n}
                onClick={handleWithdrawRequest}
                className="swiss-btn-secondary px-4 text-[12px] disabled:opacity-45"
              >
                Withdraw
              </button>
            </div>
          </div>
        )}
      </fieldset>

      {(borrower.error || borrower.status) && (
        <p
          className={`mt-3 text-[12px] ${
            borrower.error ? 'text-[var(--color-danger)]' : 'text-ink-muted'
          }`}
        >
          {borrower.error ?? borrower.status}
        </p>
      )}

      {activeCollateral && (
        <ConfirmActionDialog
          open={!stale && confirmWithdrawOpen}
          onOpenChange={setConfirmWithdrawOpen}
          tone={state.user.debt > 0n ? 'danger' : 'default'}
          title={`Withdraw ${activeCollateral.token.symbol} collateral?`}
          description="Removes collateral from your Morpho Midnight borrow position."
          rows={[
            {
              label: 'Withdraw amount',
              value: `${withdrawAmount} ${activeCollateral.token.symbol}`,
            },
            {
              label: 'Remaining debt',
              value: `${formatTokenAmount(state.user.debt, state.loanToken.decimals, 4)} ${state.loanToken.symbol}`,
            },
          ]}
          warningNote={
            state.user.debt > 0n
              ? 'You still hold active debt on this market. Withdrawing collateral lowers your health ratio and can revert or risk liquidation.'
              : undefined
          }
          confirmLabel="Confirm withdrawal"
          busy={borrower.busy}
          onConfirm={() => {
            setConfirmWithdrawOpen(false)
            void borrower.withdrawCollateral(activeCollateral.index, withdrawAmount)
          }}
        />
      )}

      <TxReceiptModal
        receipt={borrower.receiptModal}
        onDismiss={() => {
          setRepayAmount('')
          setWithdrawAmount('')
          borrower.dismissReceipt()
        }}
      />
    </article>
  )
}
