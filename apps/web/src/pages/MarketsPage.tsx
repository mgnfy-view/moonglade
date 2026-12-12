import { ComparisonQuote } from '../components/shared/ComparisonQuote'
import { TokenIcon } from '../components/shared/TokenIcon'
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { isAddress, type Address } from 'viem'
import { StatusBadge } from '../components/shared/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { DeskCardSkeleton } from '../components/ui/Skeleton'
import { WAD } from '../lib/contracts'
import { formatDateUtc, formatTokenAmount, shortAddress } from '../lib/curve'
import { discoverAllDesks, registerKnownDeskAddress, type DeskSnapshot } from '../lib/desks'
import { queryKeys } from '../lib/queryKeys'
import { useEnvironment } from '../theme/EnvironmentProvider'

type DeskFilter = 'all' | 'open' | 'inactive'

function formatLtv(lltv: bigint): string {
  const pct = (Number(lltv) / Number(WAD)) * 100
  return Number.isFinite(pct) && pct > 0 ? `${pct.toFixed(0)}%` : '—'
}

function DeskStatusBadge({ desk }: { desk: DeskSnapshot }) {
  if (desk.desk.isMatured) return <StatusBadge label="Matured" tone="muted" />
  if (desk.desk.isCutoff) return <StatusBadge label="24h cutoff" tone="warning" />
  if (desk.desk.open) return <StatusBadge label="Open" tone="active" />
  return <StatusBadge label="Paused" tone="danger" />
}

export function MarketsPage() {
  const { isDemo, demoAccountAddress } = useEnvironment()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<DeskFilter>('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [customHook, setCustomHook] = useState('')
  const [customError, setCustomError] = useState<string | null>(null)

  const discovery = useQuery({
    queryKey: queryKeys.desks.all(),
    queryFn: discoverAllDesks,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const [params, setParams] = useSearchParams()
  const intent = params.get('mode')
  const mode = intent === 'borrow' || intent === 'sell' ? intent : 'lend'
  const [amount, setAmount] = useState('')
  const [asset, setAsset] = useState('')
  const [market, setMarket] = useState('')
  const allDesks = [...(discovery.data?.desks ?? [])].sort((a, b) =>
    Number(b.desk.open) - Number(a.desk.open) || a.desk.maturity - b.desk.maturity)
  const unavailable = discovery.isError || discovery.isPaused ||
    (allDesks.length === 0 && Boolean(discovery.data?.failed.length || discovery.data?.history.warning))
  const failedDesks = discovery.data?.failed ?? []

  const assets = [...new Map(allDesks.map((d) => [d.loanToken.address, d.loanToken])).values()]
  const selectedAsset = assets.some((t) => t.address === asset) ? asset : assets[0]?.address
  const markets = [
    ...new Map(
      allDesks.filter((d) => d.loanToken.address === selectedAsset).map((d) => [d.marketId, d]),
    ).values(),
  ]
  const selectedMarket = markets.some((d) => d.marketId === market)
    ? market
    : markets[0]?.marketId
  const visibleDesks = allDesks.filter((desk) => {
    if (selectedMarket && desk.marketId !== selectedMarket) return false
    if (filter === 'open') return desk.desk.open
    if (filter === 'inactive') return !desk.desk.open
    return true
  })

  function handleAddCustomDesk(event: FormEvent) {
    event.preventDefault()
    const trimmed = customHook.trim()
    if (!isAddress(trimmed)) {
      setCustomError('Enter a valid 0x contract address on Base.')
      return
    }
    registerKnownDeskAddress(trimmed as Address)
    setCustomHook('')
    setCustomError(null)
    setDialogOpen(false)
    void queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() })
  }

  return (
    <div className="mx-auto max-w-[960px] px-4 py-7 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[34px] font-medium leading-[1.08] tracking-[-0.025em] text-ink sm:text-[42px]">
            {mode === 'sell' ? 'Sell your notes' : 'Find a fixed rate'}
          </h1>
          <p className="mt-2.5 max-w-[54ch] text-[15px] leading-[1.55] text-ink-muted">
            Choose a date and enter your amount to compare quotes including fees.
          </p>
        </div>
      </header>

      {isDemo && mode === 'lend' && (
        <aside className="mt-3 text-ink-secondary text-sm leading-relaxed">
          <details>
            <summary className="cursor-pointer font-medium">How to lend with test funds</summary>
            <ol className="mt-2 grid list-inside list-decimal gap-3 text-ink-secondary sm:grid-cols-3">
              <li>{demoAccountAddress ? 'Check your test balance. Use Get demo funds if needed.' : 'Choose “Try with demo wallet” above and wait for test funds.'}</li>
              <li>Lend 1 USDC on an open desk. Review approvals and confirm the swap.</li>
              <li>Open <Link className="underline" to="/portfolio">Portfolio</Link> to sell your notes or redeem a separate matured sample.</li>
            </ol>
          </details>
        </aside>
      )}

      <div role="group" aria-label="Transaction" className="mt-6 grid grid-cols-3 border border-hairline">
        {([['lend', 'Lend'], ['borrow', 'Borrow'], ['sell', 'Exit early']] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={mode === id}
            className="min-h-12 text-sm font-medium aria-pressed:bg-ink aria-pressed:text-canvas"
            onClick={() => {
              if (mode === id) return
              setAmount('')
              const next = new URLSearchParams(params)
              next.set('mode', id)
              setParams(next)
            }}>{label}</button>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-secondary">
        {mode === 'lend' ? 'Receive loan notes. Your payout depends on repayment.' :
          mode === 'borrow' ? 'Borrow against collateral. A drop in its value can trigger liquidation.' :
          'Sell notes you own while there’s liquidity, up to 24 hours before maturity.'}
      </p>

      {allDesks.length > 0 && (
        <div className="grid gap-4 border-b border-hairline py-5 sm:grid-cols-3">
          <label className="block font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
            Loan asset
            <select
              className="mt-1.5 block h-11 w-full border border-hairline bg-surface px-3 font-sans text-base sm:text-[13px] normal-case tracking-normal text-ink outline-none focus:border-ink"
              value={selectedAsset || ''}
              onChange={(e) => {
                setAsset(e.target.value)
                setMarket('')
                setAmount('')
              }}
            >
              {assets.map((t) => (
                <option key={t.address} value={t.address}>
                  {t.symbol} · {shortAddress(t.address)}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
            Maturity
            <select
              className="mt-1.5 block h-11 w-full border border-hairline bg-surface px-3 font-sans text-base sm:text-[13px] normal-case tracking-normal text-ink outline-none focus:border-ink"
              value={selectedMarket || ''}
              onChange={(e) => { setMarket(e.target.value); setAmount('') }}
            >
              {markets.map((d) => (
                <option key={d.marketId} value={d.marketId}>
                  {formatDateUtc(d.desk.maturity)} · {shortAddress(d.marketId)}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
            Amount (
            {mode === 'sell'
              ? (markets.find((d) => d.marketId === selectedMarket)?.noteToken.symbol ?? 'mgNOTE')
              : (assets.find((t) => t.address === selectedAsset)?.symbol ?? 'Token')}
            )
            <input
              className="mt-1.5 block h-11 w-full border border-hairline bg-surface px-3 font-sans text-base sm:text-[13px] normal-case tracking-normal text-ink outline-none focus:border-ink tabular-nums"
              inputMode="decimal"
              placeholder="Enter amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
        </div>
      )}
      {discovery.data?.history.warning && <p role="status" className="mt-3 text-sm text-ink-muted">{discovery.data.history.warning}</p>}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline py-4">
        <div className="flex items-center gap-5 text-[13px]">
          {(
            [
              { id: 'all', label: 'All desks' },
              { id: 'open', label: 'Open' },
              { id: 'inactive', label: 'Closed' },
            ] as const
          ).map((item) => {
            const active = filter === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.id)}
                className={`border-b pb-1 transition-colors ${
                  active
                    ? 'border-ink font-medium text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-4 text-[13px]">
          <span className="tabular-nums text-ink-muted">
            {unavailable ? 'Data unavailable' : discovery.isLoading
              ? 'Loading desks…'
              : `${visibleDesks.length} ${visibleDesks.length === 1 ? 'desk' : 'desks'}`}
          </span>
          <button
            type="button"
            onClick={() => void discovery.refetch()}
            aria-label="Refresh markets"
            className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${discovery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link to="/portfolio" className="text-link">
            Portfolio →
          </Link>
        </div>
      </div>

      {unavailable ? (
        <div className="mt-8 flex flex-col items-start justify-between gap-4 border border-hairline bg-surface p-8 sm:flex-row sm:items-center">
          <div>
            <p className="text-[15px] font-medium text-ink">Could not verify market data.</p>
            <p className="mt-1 text-[13px] text-ink-secondary">
              Check your connection and retry. Market availability is unknown.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void discovery.refetch()}
            className="swiss-btn-secondary px-4 py-2 text-[13px]"
          >
            Retry
          </button>
        </div>
      ) : discovery.isLoading ? (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <DeskCardSkeleton />
          <DeskCardSkeleton />
        </div>
      ) : visibleDesks.length === 0 ? (
        <div className="mt-8 border border-hairline bg-surface p-8">
          <p className="text-[15px] text-ink">{allDesks.length ? 'No desks match this filter.' : 'No desks found. Try refreshing later or import a desk under Advanced.'}</p>
          {filter !== 'all' && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-3 text-[13px] text-accent underline underline-offset-4"
            >
              Show all desks
            </button>
          )}
        </div>
      ) : (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {visibleDesks.map((desk) => (
            <article
              key={desk.hookAddress}
              className="flex flex-col justify-between border border-hairline bg-surface p-6 transition-colors hover:border-ink/40 sm:p-7"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-[18px] font-medium tracking-tight text-ink">
                        <TokenIcon address={desk.loanToken.address}/> {desk.loanToken.symbol} · <TokenIcon address={desk.collateralToken.address}/> {desk.collateralToken.symbol}
                      </h2>
                      <DeskStatusBadge desk={desk} />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">Matures {formatDateUtc(desk.desk.maturity)} · Desk {shortAddress(desk.hookAddress)}</p>
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-hairline py-4 text-sm">
                  {!amount && desk.desk.open && (
                    <div>
                      <dt className="text-ink-muted">Small trade rate</dt>
                      <dd className="text-lg font-medium tabular-nums">{desk.desk.rate > 0 ? `${desk.desk.rate.toFixed(2)}%` : '—'}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-ink-muted">Maker fee</dt>
                    <dd className="text-lg font-medium tabular-nums">{(desk.desk.feeBps / 100).toFixed(2)}%</dd>
                  </div>
                  {mode === 'borrow' && (
                    <div>
                      <dt className="text-ink-muted">Max LTV</dt>
                      <dd className="text-lg font-medium tabular-nums">{formatLtv(desk.lltv)}</dd>
                    </div>
                  )}
                  <div className="col-span-2 flex flex-wrap items-center justify-between gap-1">
                    <dt className="text-ink-muted">{mode === 'lend' ? 'Note budget' : 'Cash budget'}</dt>
                    <dd className="font-medium tabular-nums">
                      {mode === 'lend' ? formatTokenAmount(desk.budgets.noteBudget, desk.noteToken.decimals, 6) : formatTokenAmount(desk.budgets.cashBudget, desk.loanToken.decimals, 6)}{' '}
                      {mode === 'lend' ? desk.noteToken.symbol : desk.loanToken.symbol}
                    </dd>
                  </div>
                </dl>
              </div>

              <div>
                <ComparisonQuote desk={desk} mode={mode} amount={amount}/>
                <details className="mt-3 text-sm text-ink-secondary">
                  <summary className="cursor-pointer py-1">Desk details</summary>
                  <p className="mt-2 break-all">Maker {desk.maker}</p>
                  <p>{desk.curveName} · Max LTV {formatLtv(desk.lltv)}</p>
                  <p className="mt-2">Budgets limit quotes. Actual liquidity depends on the maker’s available funds.</p>
                </details>
                <Link
                  to={`/desks/${desk.hookAddress}?${new URLSearchParams(desk.desk.isMatured ? { tab: 'redeem' } : { tab: mode, amount })}`}
                  className="swiss-btn-primary mt-5 flex h-11 w-full items-center justify-between px-4 text-[13px]"
                >
                  <span>{desk.desk.isMatured ? 'Review redemption' : !desk.desk.open ? 'View closed desk' :
                    mode === 'borrow' ? 'Review borrowing' : mode === 'sell' ? 'Review sale' : 'Review lending'}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <details className="mt-8 border-t border-hairline py-4 text-sm">
        <summary className="cursor-pointer py-2">Advanced · Market data and custom desks</summary>
        <button type="button" className="swiss-btn-secondary mt-3" onClick={() => setDialogOpen(true)}>Import custom desk</button>
        <Modal
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title="Track custom desk"
          description={
            isDemo
              ? 'Load any MoongladeDeskHook deployed on the Demo Base fork.'
              : 'Load any MoongladeDeskHook contract deployed on Base mainnet.'
          }
        >
          <form onSubmit={handleAddCustomDesk} className="space-y-4">
            <div>
              <label
                htmlFor="custom-desk-address"
                className="block font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted"
              >
                Desk hook address
              </label>
              <input
                id="custom-desk-address"
                name="customDeskAddress"
                type="text"
                value={customHook}
                onChange={(e) => {
                  setCustomHook(e.target.value)
                  setCustomError(null)
                }}
                placeholder="0x..."
                className="mt-2 h-11 w-full border border-hairline bg-canvas px-3 font-mono text-[13px] text-ink outline-none focus:border-ink"
              />
              {customError && (
                <p className="mt-2 text-[12px] text-[var(--color-danger)]">{customError}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                className="swiss-btn-secondary px-4 py-2 text-[13px]"
              >
                Cancel
              </button>
              <button type="submit" className="swiss-btn-primary px-5 py-2 text-[13px]">
                Add desk
              </button>
            </div>
          </form>
        </Modal>
        {discovery.data && !discovery.data.history.warning && (
          <p className="mt-3 text-xs text-ink-muted" role="status">
            {`Indexed blocks ${discovery.data.history.low.toLocaleString()}–${discovery.data.history.high.toLocaleString()} · chain head ${discovery.data.history.tip.toLocaleString()}`}
          </p>
        )}
      </details>
      {failedDesks.length > 0 && (
        <p className="mt-6 font-mono text-[11px] text-ink-muted">
          {failedDesks.length} desk address(es) could not be verified (
          {failedDesks.map((f) => shortAddress(f.hookAddress)).join(', ')}).
        </p>
      )}
    </div>
  )
}

export default MarketsPage

