import { useMemo, useState, type ReactNode } from 'react'
import { formatUnits, type Hex } from 'viem'
import { TokenIcon } from '../../../components/shared/TokenIcon'
import { TxStepper } from '../../../components/shared/TxStepper'
import { WalletSlot } from '../../../components/shared/WalletSlot'
import { ContractAddress } from '../../../components/shared/ContractAddress'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import { PanelSkeleton } from '../../../components/ui/Skeleton'
import type { useDeskTrade } from '../../../hooks/useDeskTrade'
import { explorerTxUrl, LOCAL_FORK, type TradeMode } from '../../../lib/contracts'
import { formatCountdown, formatDateUtc, formatTokenAmount } from '../../../lib/curve'
import { QuoteAmounts, QuoteSummary } from './QuoteSummary'

export function DeskTradeForm({
  trade,
  fields,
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
  otherQuotes,
  betterQuoteAvailable,
}: {
  fields?: { asset: ReactNode; collateral: ReactNode; maturity: ReactNode }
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
  otherQuotes: ReactNode
  betterQuoteAvailable: boolean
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
      <div className="px-5 py-6 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-secondary">
          <label htmlFor="trade-amount" className="text-ink-secondary">
            {tradeMode === 'lend'
              ? 'You lend'
              : tradeMode === 'borrow'
                ? 'You borrow'
                : 'You sell'}
          </label>

        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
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
            className="min-w-0 w-full bg-transparent text-[36px] font-medium leading-tight tracking-[-0.04em] text-ink placeholder:text-ink-muted/75 focus:outline-none tabular-nums sm:text-[42px]"
          />
          {tradeMode === 'sell' && snap ? (
            <span className="flex max-w-28 shrink-0 items-center gap-2 font-medium">
              <TokenIcon address={snap.noteAddress} canonicalNote={snap.desk.canonicalNote} />
              <span className="truncate">{snap.noteToken.symbol}</span>
            </span>
          ) : fields?.asset}
        </div>

        {trade.isConnected && tradeMaxBalance && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-[13px] text-ink-secondary">
            <span className="tabular-nums">
              Wallet · {formatTokenAmount(tradeMaxBalance.raw, tradeMaxBalance.decimals, 4)} {tradeMaxBalance.symbol}
            </span>
            {tradeMaxBalance.raw > 0n && <div className="flex gap-1">
            {[0.25, 0.5, 1].map((frac) => (
              <button
                key={frac}
                type="button"
                disabled={trade.busy || !!recovery}
                onClick={() =>
                  setFractionOfBalance(frac, tradeMaxBalance.decimals, tradeMaxBalance.raw)
                }
                className="min-h-9 min-w-10 px-1 font-medium text-ink transition-colors hover:bg-accent-soft"
              >
                {frac === 1 ? 'Max' : `${Math.round(frac * 100)}%`}
              </button>
            ))}
            </div>}
          </div>
        )}

        {tradeMode === 'borrow' && snap && (
          <div className="mt-6 border-t border-hairline pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-secondary">
              <label htmlFor="collateral-amount">
                {recovery?.confirmed['supply-collateral'] ? 'Collateral supplied' : 'You deposit'}
              </label>
              {trade.isConnected && <div className="flex items-center gap-2 tabular-nums">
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
              </div>}
            </div>

            <div className="mt-2 flex items-center justify-between gap-3">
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
                className="min-w-0 w-full bg-transparent text-[36px] font-medium leading-tight tracking-[-0.04em] text-ink placeholder:text-ink-muted/75 focus:outline-none tabular-nums sm:text-[42px]"
              />
              {fields?.collateral}
            </div>

            {trade.risk && (
              <p className="mt-2.5 text-sm text-ink-secondary tabular-nums">
                Borrowing limit {formatTokenAmount(trade.risk.capacity, snap.loanToken.decimals, 2)}{' '}
                {snap.loanToken.symbol} · {ltvPct}% max LTV
              </p>
            )}
          </div>
        )}
      </div>

      {snap && (
        <div className="mx-5 border-t border-hairline pt-3 text-sm sm:mx-7">
          {tradeMode === 'sell' && (
            <div className="flex items-center justify-between text-ink-secondary">
              Payout asset {fields?.asset}
            </div>
          )}
          {fields?.maturity}
          {trade.isQuoting && !trade.quote ? (
            <p role="status">Getting your quote…</p>
          ) : trade.quote ? (
            <QuoteSummary desk={snap} mode={tradeMode} quote={trade.quote} />
          ) : tradeMode !== 'sell' && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-secondary">Indicative rate</span>
              <span className="text-lg font-medium tabular-nums">
                {snap.desk.rate > 0 ? `${snap.desk.rate.toFixed(2)}%` : '—'}
              </span>
            </div>
          )}
          <dl className="text-sm">
            {tradeMode === 'borrow' && trade.risk && !trade.isQuoting && (
              <div className="flex flex-wrap justify-between gap-2 font-medium">
                <dt>Total debt after swap</dt>
                <dd className="tabular-nums">{formatTokenAmount(trade.risk.projectedDebt, snap.loanToken.decimals, 6)} {snap.loanToken.symbol}</dd>
              </div>
            )}
          </dl>

          {trade.quote && <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">
            {tradeMode === 'lend' ? 'Payout depends on borrowers repaying in full.' :
              tradeMode === 'borrow' ? 'Repay by maturity. Your collateral can be liquidated.' :
              'Approve only the notes you want to sell. You may receive less than you lent.'}
          </p>}
          <CollapsibleSection
            open={detailsOpen}
            onOpenChange={setDetailsOpen}
            label={betterQuoteAvailable ? 'Better quote available · Compare' : 'Swap details'}
            className="mt-4 border-t border-hairline pt-2 [&>button]:min-h-10 [&>button]:w-full [&>button]:justify-between [&>button]:text-sm [&>button]:text-ink-secondary"
          >
            <dl className="mt-3 space-y-3 text-sm tabular-nums">
              {trade.quote && <QuoteAmounts desk={snap} mode={tradeMode} quote={trade.quote} />}
            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-muted">{trade.quote ? 'Maker fee included' : 'Maker fee'}</dt>
              <dd>{(snap.desk.feeBps / 100).toFixed(2)}%</dd>
            </div>
            {trade.quote && !trade.isQuoting && (
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-ink-muted">{tradeMode === 'borrow' ? 'Maximum notes sold' : 'Minimum received'}</dt>
                <dd className="tabular-nums text-ink">
                  {tradeMode === 'borrow'
                    ? `${formatTokenAmount(trade.quote.maximumInput, snap.noteToken.decimals, 6)} ${snap.noteToken.symbol}`
                    : `${formatTokenAmount(
                        trade.quote.minimumOutput,
                        tradeMode === 'lend' ? snap.noteToken.decimals : snap.loanToken.decimals,
                        6,
                      )} ${tradeMode === 'lend' ? snap.noteToken.symbol : snap.loanToken.symbol}`}
                </dd>
              </div>
            )}
            </dl>
            <div className="mt-4 space-y-3 border-t border-hairline pt-4 text-[13px] text-ink-secondary">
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
                <span>Trading ends</span>
                <span className="tabular-nums text-ink">
                  {snap.desk.isCutoff
                    ? 'Closed until maturity'
                    : nowSec > 0
                      ? `Closes in ${formatCountdown(snap.desk.cutoffAt, nowSec)}`
                      : formatDateUtc(snap.desk.cutoffAt)}
                </span>
              </div>

              <dl>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted">Desk budget</dt>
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
              <div className="flex items-center justify-between gap-4">
                <span>Loan asset</span>
                <ContractAddress address={snap.loanToken.address} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Desk hook</span>
                <ContractAddress address={snap.hookAddress} />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span>Note token</span>
                <ContractAddress address={snap.noteAddress} />
              </div>
            </div>
            {showStepper && !trade.busy && !recovery && (
              <div className="mt-5"><TxStepper steps={trade.steps} /></div>
            )}
            {otherQuotes}
          </CollapsibleSection>
        </div>
      )}

      {showStepper && (trade.busy || recovery) && (
        <div className="px-5 pt-4 sm:px-7">
          <TxStepper steps={trade.steps} />
        </div>
      )}

      <div className="px-5 pb-5 pt-3 sm:px-7 sm:pb-7 [&_.swiss-btn-primary]:justify-center!">
        {(trade.error || trade.status) && (
          <p
            className={`mb-4 flex flex-wrap items-center justify-between gap-2 text-[13px] ${
              trade.error ? 'text-[var(--color-danger)]' : 'text-ink-muted'
            }`}
          >
            {trade.error ?? trade.status}
            {trade.error && !trade.busy && <button className="text-link" type="button" onClick={trade.refresh}>Refresh</button>}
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
            {!amount.trim() && !trade.busy ? 'Enter an amount' : trade.actionLabel}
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
                    value: `${formatTokenAmount(trade.risk.projectedDebt, snap.loanToken.decimals, 6)} ${snap.loanToken.symbol}`,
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
          warningNote="Repay by maturity. If collateral falls below the required level, your position can be liquidated."
          confirmLabel={!amount.trim() && !trade.busy ? 'Enter an amount' : trade.actionLabel}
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
