import { useState } from 'react'
import { formatUnits, type Address } from 'viem'
import { TxReceiptModal } from '../../../components/shared/TxReceiptModal'
import { ConfirmActionDialog } from '../../../components/ui/ConfirmActionDialog'
import { Modal } from '../../../components/ui/Modal'
import { PanelSkeleton } from '../../../components/ui/Skeleton'
import { useNoteRedeem } from '../../../hooks/useNoteRedeem'
import { formatTokenAmount } from '../../../lib/curve'

export function RedeemNoteModal({
  noteAddress,
  open,
  onOpenChange,
}: {
  noteAddress: Address
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [sharesInput, setSharesInput] = useState('')
  const [receiverInput, setReceiverInput] = useState('')
  const [allowDustBurn, setAllowDustBurn] = useState(false)
  const [confirmDustOpen, setConfirmDustOpen] = useState(false)

  const redeem = useNoteRedeem({
    noteAddress,
    sharesInput,
    receiverInput,
    allowDustBurn,
  })

  const state = redeem.state

  function handleConfirmRedeem() {
    if (redeem.isDustZero) {
      setConfirmDustOpen(true)
      return
    }
    void redeem.redeem()
  }

  return (
    <>
      <Modal
        open={open && !redeem.receiptModal}
        onOpenChange={onOpenChange}
        title={`Redeem ${state?.noteToken.symbol ?? 'mgNOTE'}`}
        description={`Burn matured notes to withdraw ${state?.loanToken.symbol ?? 'loan'} proceeds.`}
        maxWidthClass="max-w-[460px]"
      >
        {!state ? (
          <PanelSkeleton heightClass="h-44" label="Loading note position" />
        ) : (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-[12px] text-ink-muted">
                <label htmlFor={`dialog-redeem-${noteAddress}`} className="font-medium text-ink">
                  Shares to redeem
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setSharesInput(formatUnits(state.user.noteBalance, state.noteToken.decimals))
                  }
                  className="text-accent hover:underline tabular-nums"
                >
                  Max ({formatTokenAmount(state.user.noteBalance, state.noteToken.decimals, 4)})
                </button>
              </div>
              <input
                id={`dialog-redeem-${noteAddress}`}
                type="text"
                inputMode="decimal"
                value={sharesInput}
                onChange={(e) => setSharesInput(e.target.value)}
                placeholder="0.00"
                className="mt-2 h-11 w-full border border-hairline bg-canvas px-3 text-[16px] text-ink outline-none focus:border-ink tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor={`dialog-receiver-${noteAddress}`}
                className="block text-[12px] text-ink-muted"
              >
                Recipient (optional)
              </label>
              <input
                id={`dialog-receiver-${noteAddress}`}
                type="text"
                value={receiverInput}
                onChange={(e) => setReceiverInput(e.target.value)}
                placeholder={redeem.receiver ?? '0x...'}
                className="mt-1.5 h-10 w-full border border-hairline bg-canvas px-3 font-mono text-[12px] text-ink outline-none focus:border-ink"
              />
            </div>

            <dl className="space-y-2 border-t border-hairline pt-3 text-[13px]">
              <div className="flex justify-between">
                <dt className="text-ink-muted">Estimated proceeds</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {redeem.parsedShares > 0n
                    ? `${formatTokenAmount(
                        redeem.simulatedProceeds ?? redeem.estimatedProceeds,
                        state.loanToken.decimals,
                        4,
                      )} ${state.loanToken.symbol}`
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-muted">Withdrawable liquidity</dt>
                <dd className="text-ink tabular-nums">
                  {formatTokenAmount(redeem.withdrawableLiquidity, state.loanToken.decimals, 2)}{' '}
                  {state.loanToken.symbol}
                </dd>
              </div>
            </dl>

            {redeem.partialShares && (
              <button
                className="text-[12px] font-medium text-accent hover:underline"
                type="button"
                onClick={() => setSharesInput(redeem.partialShares!)}
              >
                Use available liquidity ({redeem.partialShares} shares)
              </button>
            )}

            {redeem.isDustZero && (
              <label className="flex items-center gap-2 text-[12px] text-ink-muted">
                <input
                  id={`dialog-dust-${noteAddress}`}
                  type="checkbox"
                  checked={allowDustBurn}
                  onChange={(e) => setAllowDustBurn(e.target.checked)}
                  className="h-3.5 w-3.5 accent-ink"
                />
                Confirm zero-payout dust burn
              </label>
            )}

            {(redeem.error || redeem.status) && (
              <p
                className={`text-[12px] ${
                  redeem.error ? 'text-[var(--color-danger)]' : 'text-ink-muted'
                }`}
              >
                {redeem.error ?? redeem.status}
              </p>
            )}

            <button
              type="button"
              disabled={!redeem.canRedeem}
              onClick={handleConfirmRedeem}
              className="swiss-btn-primary h-11 w-full text-[13px] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {redeem.busy ? 'Redeeming…' : 'Confirm redemption'}
            </button>
          </div>
        )}
      </Modal>

      {state && (
        <ConfirmActionDialog
          open={confirmDustOpen}
          onOpenChange={setConfirmDustOpen}
          tone="danger"
          title="Confirm zero-payout burn?"
          description="Rounding makes this tiny note share amount return 0 underlying assets."
          rows={[
            { label: 'Notes to burn', value: `${sharesInput} ${state.noteToken.symbol}` },
            { label: 'Expected payout', value: `0 ${state.loanToken.symbol}` },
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

      <TxReceiptModal
        receipt={redeem.receiptModal}
        onDismiss={() => {
          redeem.dismissReceipt()
          setSharesInput('')
          setReceiverInput('')
          onOpenChange(false)
        }}
      />
    </>
  )
}
