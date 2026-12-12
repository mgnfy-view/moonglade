import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { type Address } from 'viem'
import { StatusBadge } from '../components/shared/StatusBadge'
import { TxReceiptModal } from '../components/shared/TxReceiptModal'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/Tabs'
import { DeskRedeemForm } from '../features/desks/components/DeskRedeemForm'
import { DeskTradeForm } from '../features/desks/components/DeskTradeForm'
import { useDeskTrade } from '../hooks/useDeskTrade'
import { useNoteRedeem } from '../hooks/useNoteRedeem'
import {
  DEFAULT_DESK_HOOK,
  DEFAULT_SLIPPAGE_BPS,
  WAD,
  type DeskTab,
  type TradeMode,
} from '../lib/contracts'
import { formatDateUtc } from '../lib/curve'

function parseInitialTab(value: string | null): DeskTab {
  if (value === 'borrow' || value === 'sell' || value === 'redeem') return value
  return 'lend'
}

export function DeskPage() {
  const { hookAddress: hookParam } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const hookAddress = (hookParam ?? DEFAULT_DESK_HOOK) as Address

  const tab = parseInitialTab(searchParams.get('tab'))
  const [amount, setAmount] = useState(() => searchParams.get('amount') ?? '')
  const [collateralAmount, setCollateralAmount] = useState('')
  const [slippageBps, setSlippageBps] = useState(DEFAULT_SLIPPAGE_BPS)

  const [redeemShares, setRedeemShares] = useState('')
  const [receiverInput, setReceiverInput] = useState('')
  const [allowDustBurn, setAllowDustBurn] = useState(false)

  function handleSelectTab(next: DeskTab) {
    setAmount('')
    setCollateralAmount('')
    const updated = new URLSearchParams(searchParams)
    updated.set('tab', next)
    updated.delete('amount')
    setSearchParams(updated, { replace: true })
  }

  const tradeMode: TradeMode = tab === 'redeem' ? 'lend' : tab

  const trade = useDeskTrade({
    hookAddress,
    mode: tradeMode,
    amount,
    collateralAmount,
    slippageBps,
  })

  // Once persisted, the journal owns these inputs. Closing it (including from another tab)
  // must never reveal an older amount underneath the recovered form.
  if (tab === 'borrow' && trade.recovery && (amount || collateralAmount)) {
    setAmount('')
    setCollateralAmount('')
  }

  const hasSavedBorrow = tab === 'borrow' && !!trade.recovery
  useEffect(() => {
    if (hasSavedBorrow && searchParams.has('amount')) {
      const updated = new URLSearchParams(searchParams)
      updated.delete('amount')
      setSearchParams(updated, { replace: true })
    }
  }, [hasSavedBorrow, searchParams, setSearchParams])

  const snap = trade.snapshot
  const noteAddress = snap?.noteAddress ?? '0x0000000000000000000000000000000000000000'

  const redeem = useNoteRedeem({
    noteAddress,
    sharesInput: redeemShares,
    receiverInput,
    allowDustBurn,
  })

  const nowSec = Number(snap?.timestamp ?? redeem.state?.timestamp ?? 0n)
  const ltvPct = snap ? ((Number(snap.lltv) / Number(WAD)) * 100).toFixed(0) : '—'

  const showStepper =
    trade.isConnected && tab !== 'redeem' &&
    trade.steps.length > 1 &&
    (trade.busy || (Boolean(trade.quote) && trade.steps.some((step) => !step.done)))

  return (
    <div className="mx-auto max-w-[580px] px-4 py-7 sm:px-6 sm:py-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/markets?mode=${tradeMode}`}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted transition-colors hover:text-ink"
        >
          <span aria-hidden="true">←</span>
          Markets
        </Link>

        <div className="flex items-center gap-2.5 text-[12px] text-ink-muted">
          {snap ? (
            <>
              <span className="font-medium text-ink">
                {snap.loanToken.symbol} · {snap.collateralToken.symbol}
              </span>
              <span className="tabular-nums">{formatDateUtc(snap.desk.maturity)}</span>
              {snap.desk.isMatured ? (
                <StatusBadge label="Matured" tone="muted" />
              ) : snap.desk.isCutoff ? (
                <StatusBadge label="24h cutoff" tone="warning" />
              ) : snap.desk.open ? (
                <StatusBadge label="Open" tone="active" />
              ) : (
                <StatusBadge label="Paused" tone="danger" />
              )}
            </>
          ) : (
            <span>Loading desk…</span>
          )}
        </div>
      </div>

      {trade.recovery && tab !== 'borrow' && (
        <button type="button" className="swiss-btn-secondary mb-4" onClick={() => handleSelectTab('borrow')}>
          Review saved borrow
        </button>
      )}

      <h1 className="sr-only">{tab === 'sell' ? 'Exit early' : tab} · {snap?.loanToken.symbol} market</h1>
      <section className="border border-hairline bg-surface">
        <Tabs value={tab} onValueChange={(value) => handleSelectTab(value as DeskTab)}>
          <TabsList aria-label="Desk action mode" className="grid-cols-4">
            <TabsTrigger value="lend">Lend</TabsTrigger>
            <TabsTrigger value="borrow">Borrow</TabsTrigger>
            <TabsTrigger value="sell">Exit early</TabsTrigger>
            <TabsTrigger value="redeem">Redeem</TabsTrigger>
          </TabsList>

          {tab !== 'redeem' ? (
            <TabsContent value={tab} className="outline-none">
              <DeskTradeForm
                trade={trade}
                tradeMode={tradeMode}
                amount={tab === 'borrow' ? trade.recovery?.intent.amount ?? amount : amount}
                onAmountChange={setAmount}
                collateralAmount={tab === 'borrow' ? trade.recovery?.intent.collateralAmount ?? collateralAmount : collateralAmount}
                onCollateralAmountChange={setCollateralAmount}
                slippageBps={tab === 'borrow' ? trade.recovery?.intent.slippageBps ?? slippageBps : slippageBps}
                onSlippageChange={setSlippageBps}
                nowSec={nowSec}
                ltvPct={ltvPct}
                showStepper={showStepper}
              />
            </TabsContent>
          ) : (
            <TabsContent value="redeem" className="outline-none">
              <DeskRedeemForm
                redeem={redeem}
                redeemShares={redeemShares}
                onRedeemSharesChange={setRedeemShares}
                receiverInput={receiverInput}
                onReceiverInputChange={setReceiverInput}
                allowDustBurn={allowDustBurn}
                onAllowDustBurnChange={setAllowDustBurn}
                noteSymbolFallback={snap?.noteToken.symbol}
                nowSec={nowSec}
              />
            </TabsContent>
          )}
        </Tabs>
      </section>

      <TxReceiptModal
        showPortfolio
        receipt={trade.receiptModal ?? redeem.receiptModal}
        onDismiss={() => {
          if (trade.receiptModal) {
            setAmount('')
            setCollateralAmount('')
            if (trade.recovery?.confirmed.swap === trade.receiptModal.hash) void trade.resolveBorrow('end')
          }
          if (redeem.receiptModal) {
            setRedeemShares('')
          }
          trade.dismissReceipt()
          redeem.dismissReceipt()
        }}
      />
    </div>
  )
}

export default DeskPage
