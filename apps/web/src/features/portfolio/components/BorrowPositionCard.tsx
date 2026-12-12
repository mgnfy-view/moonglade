import { PositionCard } from './PositionCard'
import { TokenIcon } from '../../../components/shared/TokenIcon'
import { Picker } from '../../../components/ui/Picker'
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
    <>
      <PositionCard busy={borrower.busy} summary={
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-[17px] font-medium text-ink">
              <TokenIcon address={state.loanToken.address} /> {state.loanToken.symbol} · Market {shortAddress(state.marketId)}
            </h3>
            {stale && <StatusBadge label={`Last verified at block ${state.blockNumber}`} tone="warning" />}
            {!stale && state.isMatured && state.user.debt > 0n && <StatusBadge label="Repayment overdue" tone="danger" />}
            <StatusBadge
              label={state.user.isHealthy ? 'Healthy' : 'At risk'}
              tone={state.user.isHealthy ? 'active' : 'danger'}
            />
          </div>
          <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3 text-sm tabular-nums">
            <div>
              <dt className="text-ink-muted">Debt</dt>
              <dd>{formatTokenAmount(state.user.debt, state.loanToken.decimals, 6)} {state.loanToken.symbol}</dd>
            </div>
            {activeCollateral && (
              <div>
                <dt className="text-ink-muted">Collateral</dt>
                <dd><TokenIcon address={activeCollateral.token.address} /> {formatTokenAmount(postedAmount, activeCollateral.token.decimals, 6)} {activeCollateral.token.symbol}</dd>
              </div>
            )}
            <div>
              <dt className="text-ink-muted">Maturity</dt>
              <dd>{formatDateUtc(state.maturity)}</dd>
            </div>
          </dl>
        </div>
      }>
        <fieldset disabled={stale || borrower.busy} className="grid gap-4 sm:grid-cols-2 disabled:opacity-45">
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
                className="h-12 min-w-0 flex-1 border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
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
                    <Picker label="Collateral asset" value={String(collateralIndex)}
                      className="min-h-10 border border-hairline bg-canvas px-3 text-[13px]"
                      onChange={value => setCollateralIndex(Number(value))}
                      options={state.collaterals.map(opt => ({ value: String(opt.index),
                        tokens: [opt.token.address], label: opt.token.symbol }))} />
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
                  className="h-12 min-w-0 flex-1 border border-hairline bg-canvas px-3 text-[13px] text-ink outline-none focus:border-ink tabular-nums"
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
      </PositionCard>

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
    </>
  )
}
