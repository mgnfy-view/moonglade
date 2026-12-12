import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { isAddressEqual, zeroAddress, type Address } from 'viem'
import { betterQuote, useCompetingQuotes } from '../useCompetingQuotes'
import { QuoteAmounts, QuoteSummary } from './QuoteSummary'
import type { DeskSnapshot } from '../../../lib/desks'
import { TxReceiptModal } from '../../../components/shared/TxReceiptModal'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/Tabs'
import { DeskRedeemForm } from './DeskRedeemForm'
import { DeskTradeForm } from './DeskTradeForm'
import { useDeskTrade } from '../../../hooks/useDeskTrade'
import { useNoteRedeem } from '../../../hooks/useNoteRedeem'
import {
  DEFAULT_SLIPPAGE_BPS,
  WAD,
  type DeskTab,
  type TradeMode,
} from '../../../lib/contracts'
import { marketFields } from './MarketPicker'
import { shortAddress } from '../../../lib/curve'

function parseInitialTab(value: string | null): DeskTab {
  if (value === 'borrow' || value === 'sell' || value === 'redeem') return value
  return 'lend'
}

export function SwapTicket({ hookAddress, desks }: { hookAddress: Address; desks: DeskSnapshot[] }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = parseInitialTab(searchParams.get('tab') ?? searchParams.get('mode'))
  const [amount, setAmount] = useState(() => searchParams.get('amount') ?? '')
  const [collateralIndex, setCollateralIndex] = useState<number | undefined>(() => {
    const value = searchParams.get('collateral')
    return value && /^\d{1,3}$/.test(value) ? Number(value) : undefined
  })
  const [collateralAmount, setCollateralAmount] = useState('')
  const tolerance = useLocation().state?.slippageBps
  const [slippageBps, setSlippageBps] = useState<number>([10, 50, 100].includes(tolerance) ? tolerance : DEFAULT_SLIPPAGE_BPS)

  const [redeemShares, setRedeemShares] = useState('')
  const [receiverInput, setReceiverInput] = useState('')
  const [allowDustBurn, setAllowDustBurn] = useState(false)

  function handleSelectTab(next: DeskTab) {
    setAmount('')
    setCollateralAmount('')
    const updated = new URLSearchParams(searchParams)
    updated.delete('mode')
    updated.set('tab', next)
    updated.set('desk', hookAddress)
    if (collateralIndex !== undefined) updated.set('collateral', String(collateralIndex))
    updated.delete('amount')
    setSearchParams(updated, { replace: true })
  }

  const tradeMode: TradeMode = tab === 'redeem' ? 'lend' : tab

  const trade = useDeskTrade({
    hookAddress,
    mode: tradeMode,
    collateralIndex,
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
  const noteAddress = tab === 'redeem' && snap ? snap.noteAddress : zeroAddress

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

  const locked = trade.busy || redeem.busy
  const current = snap ?? desks.find(d => isAddressEqual(d.hookAddress, hookAddress))
  const available = desks.filter(d => d.desk.open &&
    (!trade.address || !isAddressEqual(d.maker, trade.address)))
  const markets = new Map<string, DeskSnapshot>()
  if (current) markets.set(current.marketId, current)
  for (const desk of available) {
    const existing = markets.get(desk.marketId)
    if (!existing || (existing !== current && desk.desk.feeBps < existing.desk.feeBps)) {
      markets.set(desk.marketId, desk)
    }
  }
  const options = [...markets.values()].sort((a, b) => a.desk.maturity - b.desk.maturity)
  const alternatives = available.filter(d => d.marketId === current?.marketId &&
    isAddressEqual(d.noteAddress, current.noteAddress) &&
    !isAddressEqual(d.hookAddress, hookAddress))

  const quotes = useCompetingQuotes({
    desks: alternatives, selected: snap, mode: tradeMode, address: trade.address, amount, slippageBps,
    enabled: !locked && !hasSavedBorrow && tab !== 'redeem' && !trade.isWrongChain,
  })
  const best = quotes[0]
  const improved = best?.quote && !trade.isQuoting && !hasSavedBorrow && !locked &&
    (!trade.quote || betterQuote(tradeMode, best.quote, trade.quote))

  function selectDesk(desk: DeskSnapshot, index?: number) {
    if (locked || hasSavedBorrow) return
    if (isAddressEqual(desk.hookAddress, hookAddress)) {
      setCollateralAmount('')
      setCollateralIndex(index)
      const updated = new URLSearchParams(searchParams)
      updated.set('desk', hookAddress)
      if (index === undefined) updated.delete('collateral')
      else updated.set('collateral', String(index))
      updated.delete('amount')
      setSearchParams(updated, { replace: true, state: { slippageBps } })
      return
    }
    const next = new URLSearchParams({ desk: desk.hookAddress, mode: tradeMode })
    const env = searchParams.get('env')
    if (env) next.set('env', env)
    if (tradeMode === 'borrow') next.set('collateral', String(index ?? desk.selectedCollateralIndex))
    if (desk.marketId === current?.marketId && amount) next.set('amount', amount)
    navigate(`/swap?${next}`, { replace: true, state: { slippageBps } })
  }

  const fields = current && marketFields({
    markets: options, current, mode: tradeMode, select: selectDesk,
    disabled: locked || hasSavedBorrow || trade.isLoading,
  })
  const closed = snap && !snap.desk.open && !hasSavedBorrow && !locked

  const otherQuotes = alternatives.length > 0 && !hasSavedBorrow && (
    <section className="mt-4 space-y-4 text-sm">
      <h3 className="font-medium text-ink">Compare other quotes</h3>
      {quotes.map(({ desk, quote, ready, failed }) => (
        <div className="border-t border-hairline pt-3" key={desk.hookAddress}>
          <p>Desk {shortAddress(desk.hookAddress)} · {(desk.desk.feeBps / 100).toFixed(2)}% fee</p>
          {quote ? (
            <div className="mt-3">
              <QuoteSummary desk={desk} mode={tradeMode} quote={quote} />
              <dl className="space-y-2 text-sm"><QuoteAmounts desk={desk} mode={tradeMode} quote={quote} /></dl>
              {trade.address && <p className="mt-2 text-xs">{ready ? 'Swap simulation passed.' : 'Simulation failed. Check balances, approvals and collateral.'}</p>}
            </div>
          ) : amount && <p className="mt-2">{failed ? 'Quote unavailable.' : 'Checking quote…'}</p>}
          <button className="swiss-btn-secondary mt-2" type="button" disabled={locked} onClick={() => selectDesk(desk, current?.selectedCollateralIndex)}>
            Use this desk
          </button>
        </div>
      ))}
    </section>
  )

  return (
    <>
      {trade.recovery && tab !== 'borrow' && (
        <button type="button" disabled={locked} className="swiss-btn-secondary mb-4" onClick={() => handleSelectTab('borrow')}>
          Review saved borrow
        </button>
      )}

      <section className="border border-hairline bg-surface">
        <Tabs activationMode="manual" value={tab} onValueChange={(value) => handleSelectTab(value as DeskTab)}>
          <TabsList aria-label="Swap action" className={tab === 'redeem' ? 'grid-cols-4' : 'grid-cols-3'}>
            {([['lend', 'Lend'], ['borrow', 'Borrow'], ['sell', 'Exit early'], ['redeem', 'Redeem']] as const).filter(([value]) => value !== 'redeem' || tab === 'redeem').map(([value, label]) => (
              <TabsTrigger key={value} className="text-sm data-[state=active]:bg-accent-soft" disabled={locked} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {fields && (closed || tab === 'redeem') && (
            <div className="px-5 pt-4 sm:px-7">
              <div className="flex justify-between">{fields.asset}{fields.collateral}</div>
              {fields.maturity}
            </div>
          )}

          {tab !== 'redeem' && closed && snap ? (
            <TabsContent value={tab} className="p-6 text-sm">
              <p>{snap.desk.isMatured ? 'This market has matured.' : snap.desk.isCutoff ? 'Trading has closed for this maturity.' : 'This desk is paused.'}</p>
              {snap.desk.isMatured && <button type="button" className="swiss-btn-primary mt-4" onClick={() => handleSelectTab('redeem')}>Redeem notes</button>}
              {otherQuotes}
              <Link to="/portfolio" className="mt-4 block text-link">View positions →</Link>
            </TabsContent>
          ) : tab !== 'redeem' ? (
            <TabsContent value={tab} className="outline-none">
              <DeskTradeForm
                fields={fields}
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
                otherQuotes={otherQuotes}
                betterQuoteAvailable={!!improved}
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
    </>
  )
}
