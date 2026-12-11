import { useState } from 'react'
import { formatUnits } from 'viem'
import { WalletSlot } from '../../../components/shared/WalletSlot'
import { CollapsibleSection } from '../../../components/ui/CollapsibleSection'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import { PanelSkeleton } from '../../../components/ui/Skeleton'
import type { useNoteRedeem } from '../../../hooks/useNoteRedeem'
import { explorerAddressUrl } from '../../../lib/contracts'
import { formatCountdown, formatDateUtc, formatTokenAmount, shortAddress } from '../../../lib/curve'

export function DeskRedeemForm({
  redeem,
  redeemShares,
  onRedeemSharesChange,
  receiverInput,
  onReceiverInputChange,
  allowDustBurn,
  onAllowDustBurnChange,
  noteSymbolFallback = 'mgNOTE',
  nowSec,
}: {
  redeem: ReturnType<typeof useNoteRedeem>
  redeemShares: string
  onRedeemSharesChange: (value: string) => void
  receiverInput: string
  onReceiverInputChange: (value: string) => void
  allowDustBurn: boolean
  onAllowDustBurnChange: (value: boolean) => void
  noteSymbolFallback?: string
  nowSec: number
}) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [confirmDustOpen, setConfirmDustOpen] = useState(false)

  function setRedeemFraction(fraction: number) {
    if (!redeem.state || redeem.state.user.noteBalance <= 0n) return
    const bal = redeem.state.user.noteBalance
    const scaled = fraction === 1 ? bal : (bal * BigInt(Math.round(fraction * 100))) / 100n
    onRedeemSharesChange(formatUnits(scaled, redeem.state.noteToken.decimals))
  }

  function handleRedeemClick() {
    if (redeem.isDustZero) {
      setConfirmDustOpen(true)
      return
    }
    void redeem.redeem()
  }

  if (redeem.isLoading && !redeem.state) {
    return <PanelSkeleton heightClass="h-72" label="Loading redemption state" />
  }

  return (
    <div>
      <div className="p-6 sm:p-7">
        <div className="flex items-center justify-between gap-2 text-[12px] text-ink-muted">
          <label htmlFor="redeem-shares" className="font-medium text-ink">
            Notes to redeem
          </label>

          {redeem.state && (
            <div className="flex items-center gap-2 tabular-nums">
              <span>
                Wallet:{' '}
                {formatTokenAmount(redeem.state.user.noteBalance, redeem.state.noteToken.decimals, 4)}{' '}
                {redeem.state.noteToken.symbol}
              </span>
              {redeem.state.user.noteBalance > 0n && (
                <button
                  type="button"
                  onClick={() => setRedeemFraction(1)}
                  className="font-medium text-accent hover:underline"
                >
                  Max
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3">
          <input
            id="redeem-shares"
            name="redeemShares"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={redeemShares}
            onChange={(e) => onRedeemSharesChange(e.target.value)}
            placeholder="0.00"
            className="w-full bg-transparent text-[38px] font-medium leading-none tracking-[-0.02em] text-ink placeholder:text-ink-muted/40 focus:outline-none tabular-nums sm:text-[44px]"
          />
          <span className="shrink-0 border border-hairline bg-canvas px-3 py-1.5 font-mono text-[12px] font-medium text-ink">
            {redeem.state?.noteToken.symbol ?? noteSymbolFallback}
          </span>
        </div>

        {redeem.state && redeem.state.user.noteBalance > 0n && (
          <div className="mt-3 flex items-center gap-2">
            {[0.25, 0.5, 1].map((frac) => (
              <button
                key={frac}
                type="button"
                onClick={() => setRedeemFraction(frac)}
                className="border border-hairline px-2.5 py-1 font-mono text-[11px] text-ink-muted transition-colors hover:border-ink hover:text-ink"
              >
                {frac === 1 ? 'Max' : `${Math.round(frac * 100)}%`}
              </button>
            ))}
          </div>
        )}

        {redeem.partialShares && (
          <button
            className="mt-3 text-[12px] font-medium text-accent hover:underline"
            type="button"
            onClick={() => onRedeemSharesChange(redeem.partialShares!)}
          >
            Use available liquidity ({redeem.partialShares} shares)
          </button>
        )}

        {redeem.isDustZero && (
          <label className="mt-4 flex items-center gap-2 text-[12px] text-ink-muted">
            <input
              id="allow-dust-burn"
              type="checkbox"
              checked={allowDustBurn}
              onChange={(e) => onAllowDustBurnChange(e.target.checked)}
              className="h-3.5 w-3.5 accent-ink"
            />
            Confirm zero-payout dust burn
          </label>
        )}
      </div>

      {redeem.state && (
        <div className="border-t border-hairline px-6 py-4 text-[13px] sm:px-7">
          <dl className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-muted">Estimated proceeds</dt>
              <dd className="font-medium text-ink tabular-nums">
                {redeem.parsedShares > 0n
                  ? `${formatTokenAmount(
                      redeem.simulatedProceeds ?? redeem.estimatedProceeds,
                      redeem.state.loanToken.decimals,
                      4,
                    )} ${redeem.state.loanToken.symbol}`
                  : '—'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-muted">Maturity status</dt>
              <dd className="text-ink tabular-nums">
                {redeem.state.isMatured
                  ? `Matured (${formatDateUtc(redeem.state.maturity)})`
                  : nowSec > 0
                    ? `Matures in ${formatCountdown(redeem.state.maturity, nowSec)}`
                    : formatDateUtc(redeem.state.maturity)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-muted">Withdrawable liquidity</dt>
              <dd
                className={`tabular-nums ${
                  redeem.liquidityShortfall ? 'text-[var(--color-danger)]' : 'text-ink'
                }`}
              >
                {formatTokenAmount(
                  redeem.withdrawableLiquidity,
                  redeem.state.loanToken.decimals,
                  2,
                )}{' '}
                {redeem.state.loanToken.symbol}
              </dd>
            </div>
          </dl>

          <CollapsibleSection
            open={detailsOpen}
            onOpenChange={setDetailsOpen}
            label="Details"
            className="mt-3.5"
          >
            <div className="mt-3 space-y-3 border-t border-hairline pt-3 text-[12px] text-ink-muted">
              <div>
                <label htmlFor="redeem-receiver" className="block text-ink-muted">
                  Custom recipient address (defaults to connected wallet)
                </label>
                <input
                  id="redeem-receiver"
                  name="redeemReceiver"
                  type="text"
                  value={receiverInput}
                  onChange={(e) => onReceiverInputChange(e.target.value)}
                  placeholder={redeem.receiver ?? '0x...'}
                  className="mt-1.5 h-9 w-full border border-hairline bg-canvas px-2.5 font-mono text-[12px] text-ink outline-none focus:border-ink"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span>Note contract</span>
                <a
                  href={explorerAddressUrl(redeem.state.noteAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-link"
                >
                  {shortAddress(redeem.state.noteAddress)} ↗
                </a>
              </div>
            </div>
          </CollapsibleSection>
        </div>
      )}

      <div className="border-t border-hairline p-6 sm:p-7">
        {(redeem.error || redeem.status) && (
          <p
            className={`mb-3 text-[12px] ${
              redeem.error ? 'text-[var(--color-danger)]' : 'text-ink-muted'
            }`}
          >
            {redeem.error ?? redeem.status}
          </p>
        )}

        {!redeem.isConnected ? (
          <WalletSlot primary />
        ) : redeem.isWrongChain ? (
          <button
            type="button"
            onClick={() => void redeem.switchToBase()}
            className="swiss-btn-primary h-12 w-full text-[14px]"
          >
            Switch network to Base
          </button>
        ) : (
          <button
            type="button"
            disabled={!redeem.canRedeem}
            onClick={handleRedeemClick}
            className="swiss-btn-primary h-12 w-full text-[14px] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {redeem.busy ? 'Redeeming…' : 'Redeem at maturity'}
          </button>
        )}
      </div>

      {redeem.state && (
        <ConfirmActionDialog
          open={confirmDustOpen}
          onOpenChange={setConfirmDustOpen}
          tone="danger"
          title="Confirm zero-payout burn?"
          description="Rounding makes this tiny note share amount return 0 underlying assets."
          rows={[
            { label: 'Notes to burn', value: `${redeemShares} ${redeem.state.noteToken.symbol}` },
            { label: 'Expected payout', value: `0 ${redeem.state.loanToken.symbol}` },
          ]}
          warningNote="Burning these notes is irreversible and yields zero loan tokens."
          confirmLabel="Burn zero-payout shares"
          busy={redeem.busy}
          onConfirm={() => {
            setConfirmDustOpen(false)
            void redeem.redeem()
          }}
        />
      )}
    </div>
  )
}
