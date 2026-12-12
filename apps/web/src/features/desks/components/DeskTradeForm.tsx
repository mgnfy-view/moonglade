import { useMemo, useState } from 'react'
import { formatUnits, type Hex } from 'viem'
import { TokenIcon } from '../../../components/shared/TokenIcon'
import { TxStepper } from '../../../components/shared/TxStepper'
import { WalletSlot } from '../../../components/shared/WalletSlot'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import { PanelSkeleton } from '../../../components/ui/Skeleton'
import type { useDeskTrade } from '../../../hooks/useDeskTrade'
import { explorerAddressUrl, explorerTxUrl, LOCAL_FORK, type TradeMode } from '../../../lib/contracts'
import { formatCountdown, formatDateUtc, formatTokenAmount, shortAddress } from '../../../lib/curve'
import { executionApr } from '../../../lib/desks'

export function DeskTradeForm({
  trade,
  tradeMode,
  amount,
  onAmountChange,
  collateralAmount,
  onCollateralAmountChange,
  slippageBps,
  onSlippageChange,
  nowSec,
  ltvPct,
  showStepper,
}: {
  trade: ReturnType<typeof useDeskTrade>
  tradeMode: TradeMode
  amount: string
  onAmountChange: (value: string) => void
  collateralAmount: string
  onCollateralAmountChange: (value: string) => void
  slippageBps: number
  onSlippageChange: (value: number) => void
  nowSec: number
  ltvPct: string
  showStepper: boolean
}) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [confirmBorrowOpen, setConfirmBorrowOpen] = useState(false)
  const [walletHash, setWalletHash] = useState('')
  const recovery = tradeMode === 'borrow' ? trade.recovery : null
  const snap = trade.snapshot

  const tradeMaxBalance = useMemo(() => {
    if (!snap) return null
    if (tradeMode === 'lend') {
      return {
        raw: snap.user.loanBalance,
        decimals: snap.loanToken.decimals,
        symbol: snap.loanToken.symbol,
      }
    }
    if (tradeMode === 'sell') {
      return {
        raw: snap.user.noteBalance,
        decimals: snap.noteToken.decimals,
        symbol: snap.noteToken.symbol,
      }
    }
    return null
  }, [snap, tradeMode])

  function setFractionOfBalance(fraction: number, decimals: number, balance: bigint) {
    if (balance <= 0n) return
    const scaled = fraction === 1 ? balance : (balance * BigInt(Math.round(fraction * 100))) / 100n
    onAmountChange(formatUnits(scaled, decimals))
  }

  function setMaxCollateral() {
    if (!snap || snap.user.collateralBalance <= 0n) return
    onCollateralAmountChange(formatUnits(snap.user.collateralBalance, snap.collateralToken.decimals))
  }

  function endBorrow(action: 'end' | 'rejected') {
    onAmountChange('')
    onCollateralAmountChange('')
    setWalletHash('')
    void trade.resolveBorrow(action)
  }

  function handlePrimaryClick() {
    if (tradeMode === 'borrow') {
      setConfirmBorrowOpen(true)
      return
    }
    void trade.execute()
  }

  if (trade.isLoading && !snap) {
    return <PanelSkeleton heightClass="h-80" label="Loading desk state" />
  }

  return (
    <div>
      {recovery && !trade.busy && (
        <div className="space-y-3 border-b border-hairline p-6 text-[13px] sm:px-7">
          <p className="font-medium">{recovery.confirmed.swap ? 'Borrow confirmed' : 'Saved borrow'}</p>
          {Object.entries(recovery.confirmed).map(([id, hash]) => (
            <p key={id} className="break-all">
              {id.replaceAll('-', ' ')} confirmed · {LOCAL_FORK ? <code>{hash}</code> : (
                <a href={explorerTxUrl(hash)} target="_blank" rel="noreferrer" className="text-link">View transaction ↗</a>
              )}
            </p>
          ))}
          {recovery.pending ? (
            <>
              <p>Check the receipt for {recovery.pending.id.replaceAll('-', ' ')} before continuing.</p>
              {recovery.pending.hash && <p className="break-all font-mono text-xs">{recovery.pending.hash}</p>}
              <label className="block">
                {recovery.pending.hash ? 'Replacement hash, if replaced' : 'Transaction hash from wallet activity'}
                <input type="text" value={walletHash} onChange={(e) => setWalletHash(e.target.value.trim())}
                  placeholder="0x…" className="mt-1 block w-full border border-hairline bg-canvas p-2 font-mono" />
              </label>
              <button type="button" className="swiss-btn-secondary px-3 py-1.5"
                onClick={() => void trade.resolveBorrow('check', walletHash ? walletHash as Hex : undefined)}>
                Check receipt
              </button>
              {!recovery.pending.hash && (
                <div className="space-y-2">
                  <p>If you rejected this request in your wallet and wallet activity shows no submission, you can close this borrow.</p>
                  <button type="button" className="swiss-btn-secondary px-3 py-1.5" onClick={() => endBorrow('rejected')}>
                    I rejected the request. Close this borrow
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              {!recovery.confirmed.swap && <p>Review the current quote to continue. Confirmed collateral stays in your Midnight position.</p>}
              <button type="button" className="swiss-btn-secondary px-3 py-1.5"
                onClick={() => endBorrow('end')}>
                {recovery.confirmed.swap ? 'Done' : 'End saved borrow'}
              </button>
            </>
          )}
        </div>
      )}
      <div className="p-6 sm:p-7">
        <div className="flex items-center justify-between gap-2 text-[12px] text-ink-muted">
          <label htmlFor="trade-amount" className="font-medium text-ink">
            {tradeMode === 'lend'
              ? 'Amount to lend'
              : tradeMode === 'borrow'
                ? 'Amount to borrow'
                : 'Notes to sell'}
          </label>

          {tradeMaxBalance && snap && (
            <div className="tabular-nums">
              <span>
                Wallet: {formatTokenAmount(tradeMaxBalance.raw, tradeMaxBalance.decimals, 4)}{' '}
                {tradeMaxBalance.symbol}
              </span>
            </div>
          )}
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3">
          <input
            id="trade-amount"
            name="tradeAmount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            disabled={trade.busy || !!recovery}
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            placeholder="0.00"
            className="w-full bg-transparent text-[38px] font-medium leading-none tracking-[-0.02em] text-ink placeholder:text-ink-muted/40 focus:outline-none tabular-nums sm:text-[44px]"
          />
          <span className="inline-flex shrink-0 items-center gap-1.5 border border-hairline bg-canvas px-3 py-1.5 font-mono text-[12px] font-medium text-ink">
            {snap && (
              <TokenIcon
                address={tradeMode === 'sell' ? snap.noteAddress : snap.loanToken.address}
                canonicalNote={tradeMode === 'sell' && snap.desk.canonicalNote}
              />
            )}
            {tradeMode === 'sell'
              ? (snap?.noteToken.symbol ?? 'mgNOTE')
              : (snap?.loanToken.symbol ?? 'USDC')}
          </span>
        </div>

        {tradeMaxBalance && tradeMaxBalance.raw > 0n && (
          <div className="mt-3 flex items-center gap-2">
            {[0.25, 0.5, 1].map((frac) => (
              <button
                key={frac}
                type="button"
                onClick={() =>
                  setFractionOfBalance(frac, tradeMaxBalance.decimals, tradeMaxBalance.raw)
                }
                className="border border-hairline px-2.5 py-1 font-mono text-[11px] text-ink-muted transition-colors hover:border-ink hover:text-ink"
              >
                {frac === 1 ? 'Max' : `${Math.round(frac * 100)}%`}
              </button>
            ))}
          </div>
        )}

        {tradeMode === 'borrow' && snap && (
          <div className="mt-6 border-t border-hairline pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-muted">
              <label htmlFor="collateral-amount" className="font-medium text-ink">
                {recovery?.confirmed['supply-collateral'] ? 'Already supplied' : 'Add'} {snap.collateralToken.symbol} collateral
              </label>
              <div className="flex items-center gap-2 tabular-nums">
                <span>
                  Posted:{' '}
                  {formatTokenAmount(snap.user.postedCollateral, snap.collateralToken.decimals, 4)}{' '}
                  · Wallet:{' '}
                  {formatTokenAmount(
                    snap.user.collateralBalance,
                    snap.collateralToken.decimals,
                    4,
                  )}
                </span>
                {snap.user.collateralBalance > 0n && !recovery && !trade.busy && (
                  <button
                    type="button"
                    onClick={setMaxCollateral}
                    className="font-medium text-accent hover:underline"
                  >
                    Max
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-3">
              <input
                id="collateral-amount"
                name="collateralAmount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                disabled={trade.busy || !!recovery}
                value={collateralAmount}
                onChange={(e) => onCollateralAmountChange(e.target.value)}
                placeholder="0.00"
                className="w-full bg-transparent text-[28px] font-medium leading-none tracking-[-0.02em] text-ink placeholder:text-ink-muted/40 focus:outline-none tabular-nums"
              />
              <span className="shrink-0 border border-hairline bg-canvas px-3 py-1 font-mono text-[12px] font-medium text-ink">
                {snap.collateralToken.symbol}
              </span>
            </div>

            {trade.risk && (
              <p className="mt-2.5 text-[12px] text-ink-muted tabular-nums">
                Borrow capacity:{' '}
                {formatTokenAmount(trade.risk.capacity, snap.loanToken.decimals, 2)}{' '}
                {snap.loanToken.symbol} ({ltvPct}% max LTV). Debt after swap:{' '}
                {formatTokenAmount(trade.risk.projectedDebt, snap.loanToken.decimals, 2)}{' '}
                {snap.loanToken.symbol}.
              </p>
            )}
          </div>
        )}
      </div>

      {snap && (
        <div className="border-t border-hairline px-6 py-4 text-[13px] sm:px-7">
          <dl className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-muted">
                {tradeMode === 'lend'
                  ? 'Notes to receive'
                  : tradeMode === 'borrow'
                    ? 'Cash to receive'
                    : 'Proceeds to receive'}
              </dt>
              <dd className="font-medium text-ink tabular-nums">
                {trade.isQuoting
                  ? 'Quoting…'
                  : trade.quote
                    ? `${formatTokenAmount(
                        trade.quote.amountOut,
                        tradeMode === 'lend' ? snap.noteToken.decimals : snap.loanToken.decimals,
                        4,
                      )} ${tradeMode === 'lend' ? snap.noteToken.symbol : snap.loanToken.symbol}`
                    : '—'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt
                className="text-ink-muted"
                title="Simple annualized yield at this quote, using current note backing"
              >
                Implied execution APR
              </dt>
              <dd className="text-ink tabular-nums">
                {trade.quote ? executionApr(snap, trade.quote, tradeMode) : '—'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-muted">Maturity</dt>
              <dd className="text-ink tabular-nums">{formatDateUtc(snap.desk.maturity)}</dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-muted">Available capacity</dt>
              <dd className="text-ink tabular-nums">
                {formatTokenAmount(
                  tradeMode === 'lend' ? snap.budgets.noteBudget : snap.budgets.cashBudget,
                  tradeMode === 'lend' ? snap.noteToken.decimals : snap.loanToken.decimals,
                  2,
                )}{' '}
                {tradeMode === 'lend' ? snap.noteToken.symbol : snap.loanToken.symbol}
              </dd>
            </div>
          </dl>

          <CollapsibleSection
            open={detailsOpen}
            onOpenChange={setDetailsOpen}
            label="Details"
            className="mt-3.5"
          >
            <div className="mt-3 space-y-2.5 border-t border-hairline pt-3 text-[12px] text-ink-muted">
              <div className="flex items-center justify-between gap-4">
                <span>Slippage tolerance</span>
                <div className="flex items-center gap-1.5">
                  {[10, 50, 100].map((bps) => (
                    <button
                      key={bps}
                      type="button"
                      disabled={trade.busy || !!recovery}
                      onClick={() => onSlippageChange(bps)}
                      className={`border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                        slippageBps === bps
                          ? 'border-ink bg-ink text-canvas'
                          : 'border-hairline text-ink-muted hover:text-ink'
                      }`}
                    >
                      {(bps / 100).toFixed(1)}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span>24h pre-maturity cutoff</span>
                <span className="tabular-nums text-ink">
                  {snap.desk.isCutoff
                    ? 'Trading closed for redemption'
                    : nowSec > 0
                      ? `Closes in ${formatCountdown(snap.desk.cutoffAt, nowSec)}`
                      : formatDateUtc(snap.desk.cutoffAt)}
                </span>
              </div>

              {trade.quote && (
                <div className="flex items-center justify-between gap-4">
                  <span>{tradeMode === 'borrow' ? 'Max input guard' : 'Minimum output'}</span>
                  <span className="tabular-nums text-ink">
                    {tradeMode === 'borrow'
                      ? `${formatTokenAmount(trade.quote.maximumInput, snap.noteToken.decimals, 4)} ${snap.noteToken.symbol}`
                      : `${formatTokenAmount(
                          trade.quote.minimumOutput,
                          tradeMode === 'lend' ? snap.noteToken.decimals : snap.loanToken.decimals,
                          4,
                        )} ${tradeMode === 'lend' ? snap.noteToken.symbol : snap.loanToken.symbol}`}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-4">
                <span>Desk hook</span>
                <a
                  href={explorerAddressUrl(snap.hookAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-link"
                >
                  {shortAddress(snap.hookAddress)} ↗
                </a>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span>Note token</span>
                <a
                  href={explorerAddressUrl(snap.noteAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-link"
                >
                  {shortAddress(snap.noteAddress)} ↗
                </a>
              </div>
            </div>
          </CollapsibleSection>
        </div>
      )}

      {showStepper && (
        <div className="border-t border-hairline px-6 py-4 sm:px-7">
          <TxStepper steps={trade.steps} />
        </div>
      )}

      <div className="border-t border-hairline p-6 sm:p-7">
        {(trade.error || trade.status) && (
          <p
            className={`mb-3 text-[12px] ${
              trade.error ? 'text-[var(--color-danger)]' : 'text-ink-muted'
            }`}
          >
            {trade.error ?? trade.status}
            {trade.error && !trade.busy && <button className="ml-2 text-link" type="button" onClick={trade.refresh}>Refresh</button>}
          </p>
        )}

        {!trade.isConnected ? (
          <WalletSlot primary />
        ) : trade.isWrongChain ? (
          <button
            type="button"
            onClick={() => void trade.switchToBase()}
            className="swiss-btn-primary h-12 w-full text-[14px]"
          >
            Switch network to Base
          </button>
        ) : (
          <button
            type="button"
            disabled={!trade.canSubmit}
            onClick={handlePrimaryClick}
            className="swiss-btn-primary h-12 w-full text-[14px] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {trade.actionLabel}
          </button>
        )}
      </div>

      {snap && trade.quote && (
        <ConfirmActionDialog
          open={confirmBorrowOpen}
          onOpenChange={setConfirmBorrowOpen}
          tone="warning"
          title={`Confirm ${snap.loanToken.symbol} borrow`}
          description="Review collateral posting, projected debt on Morpho Midnight, and execution steps before signing."
          rows={[
            {
              label: 'Receive cash',
              value: `${formatTokenAmount(trade.quote.amountOut, snap.loanToken.decimals, 4)} ${snap.loanToken.symbol}`,
            },
            ...(collateralAmount.trim() !== '' && Number(collateralAmount) > 0
              ? [{ label: trade.collateralToSupply === 0n ? 'Already supplied' : 'Add collateral', value: `${collateralAmount} ${snap.collateralToken.symbol}` }]
              : []),
            ...(trade.risk
              ? [
                  {
                    label: 'Projected debt',
                    value: `${formatTokenAmount(trade.risk.projectedDebt, snap.loanToken.decimals, 2)} ${snap.loanToken.symbol}`,
                  },
                  {
                    label: 'Borrow capacity',
                    value: `${formatTokenAmount(trade.risk.capacity, snap.loanToken.decimals, 2)} ${snap.loanToken.symbol}`,
                  },
                ]
              : []),
            {
              label: 'Maximum notes to sell',
              value: `${formatUnits(trade.quote.maximumInput, snap.noteToken.decimals)} ${snap.noteToken.symbol}`,
            },
            {
              label: 'Maximum mint allowance',
              value: `${formatUnits(trade.quote.borrowUnits, snap.noteToken.decimals)} credit units`,
            },
            {
              label: 'Pending signatures',
              value: `${trade.steps.filter((s) => !s.done).length} of ${trade.steps.length}`,
            },
          ]}
          warningNote="Debt accrues against your Midnight collateral position until repaid at or before maturity."
          confirmLabel={trade.actionLabel}
          busy={trade.busy}
          onConfirm={() => {
            setConfirmBorrowOpen(false)
            void trade.execute()
          }}
        />
      )}
    </div>
  )
}
