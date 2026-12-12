import { useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { isAddress, isAddressEqual, type Address } from 'viem'
import { useActiveWallet } from '../hooks/useActiveWallet'
import { StatusBadge } from '../components/shared/StatusBadge'
import { WalletSlot } from '../components/shared/WalletSlot'
import { Modal } from '../components/ui/Modal'
import { KpiStripSkeleton, PanelSkeleton } from '../components/ui/Skeleton'
import { BorrowPositionCard } from '../features/portfolio/components/BorrowPositionCard'
import { RedeemNoteModal } from '../features/portfolio/components/RedeemNoteModal'
import { loadPortfolioPositions, type PortfolioPositions } from '../features/portfolio/positions'
import { formatDateUtc, formatTokenAmount, formatTokenTotals } from '../lib/curve'
import { registerKnownNoteAddress, type DeskSnapshot } from '../lib/desks'
import { queryKeys } from '../lib/queryKeys'
import { useEnvironment } from '../theme/EnvironmentProvider'


export function PortfolioPage() {
  const { address, isConnected } = useActiveWallet()
  const { isDemo } = useEnvironment()
  const queryClient = useQueryClient()
  const [trackOpen, setTrackOpen] = useState(false)
  const [trackAddress, setTrackAddress] = useState('')
  const [trackError, setTrackError] = useState<string | null>(null)
  const [redeemTarget, setRedeemTarget] = useState<Address | null>(null)

  const portfolioQuery = useQuery({
    queryKey: queryKeys.portfolio.positions(address),
    queryFn: ({ queryKey, signal }) => {
      if (!address) throw new Error('Connect a wallet to load positions.')
      return loadPortfolioPositions(address, queryClient.getQueryData<PortfolioPositions>(queryKey), signal)
    },
    enabled: isConnected && Boolean(address),
    staleTime: 15_000,
    refetchInterval: 30_000,
  })

  const { data } = portfolioQuery
  const loading = isConnected && portfolioQuery.isLoading
  const status = portfolioQuery.isError || portfolioQuery.isPaused
    ? (data?.notes.length ? 'stale' : 'unavailable')
    : data?.status ?? 'unavailable'
  const complete = status === 'complete'
  const desks = data?.desks
  const notes = useMemo(() => data?.notes ?? [], [data?.notes])
  const staleNotes = useMemo(() => new Set(
    status === 'stale' ? notes.map(note => note.noteAddress.toLowerCase()) : data?.failedNotes,
  ), [status, notes, data?.failedNotes])

  const activeLending = notes.filter(note => note.user.noteBalance > 0n)
    .sort((a, b) => a.maturity - b.maturity)
  const activeBorrowing = useMemo(() => {
    const markets = new Map<string, (typeof notes)[number]>()
    for (const note of notes) {
      const key = note.marketId.toLowerCase()
      const current = markets.get(key)
      if (!current || note.blockNumber > current.blockNumber ||
        (note.blockNumber === current.blockNumber && staleNotes.has(current.noteAddress.toLowerCase()))) {
        markets.set(key, note)
      }
    }
    return [...markets.values()].filter(note =>
      note.user.debt > 0n || note.user.postedCollaterals.some(amount => amount > 0n))
  }, [notes, staleNotes])

  const totalNotesDisplay = isConnected && (complete || activeLending.length)
    ? formatTokenTotals(activeLending.map(n => ({ token: n.noteToken, amount: n.user.noteBalance }))) : '—'
  const totalDebtDisplay = isConnected && (complete || activeBorrowing.some(n => n.user.debt > 0n))
    ? formatTokenTotals(activeBorrowing.map(n => ({ token: n.loanToken, amount: n.user.debt }))) : '—'

  function refresh() {
    void portfolioQuery.refetch()
  }

  function findDeskForNote(noteAddress: Address): DeskSnapshot | undefined {
    return desks?.find((d) => d.desk.open && isAddressEqual(d.noteAddress, noteAddress))
  }

  function handleTrackNote(event: FormEvent) {
    event.preventDefault()
    const trimmed = trackAddress.trim()
    if (!isAddress(trimmed)) {
      setTrackError('Enter a valid 0x note token address on Base.')
      return
    }
    registerKnownNoteAddress(trimmed as Address)
    setTrackAddress('')
    setTrackError(null)
    setTrackOpen(false)
    void queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.all() })
  }

  return (
    <div className="mx-auto max-w-[960px] px-4 py-7 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-6 border-b border-hairline pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-[34px] font-medium leading-[1.08] tracking-[-0.025em] text-ink sm:text-[42px]">
            Your portfolio
          </h1>
          <p className="mt-2.5 max-w-[54ch] text-[15px] leading-[1.55] text-ink-muted">
            Manage your notes, debt and collateral.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {isConnected && <button
            type="button"
            onClick={refresh}
            disabled={loading || portfolioQuery.isFetching}
            aria-label="Refresh portfolio"
            className="swiss-btn-secondary px-3 py-2 text-[13px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${portfolioQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>}

          <button
            type="button"
            onClick={() => setTrackOpen(true)}
            className="swiss-btn-secondary px-4 py-2 text-[13px]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
            Track note
          </button>

          <Modal
            open={trackOpen}
            onOpenChange={setTrackOpen}
            title="Track note contract"
            description="Add any MoongladeNote contract address to monitor its balance and maturity."
          >
            <form onSubmit={handleTrackNote} className="space-y-4">
              <div>
                <label
                  htmlFor="track-note-address"
                  className="block font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted"
                >
                  Note address
                </label>
                <input
                  id="track-note-address"
                  type="text"
                  value={trackAddress}
                  onChange={(e) => {
                    setTrackAddress(e.target.value)
                    setTrackError(null)
                  }}
                  placeholder="0x..."
                  className="mt-2 h-11 w-full border border-hairline bg-canvas px-3 font-mono text-[13px] text-ink outline-none focus:border-ink"
                />
                {trackError && (
                  <p className="mt-2 text-[12px] text-[var(--color-danger)]">{trackError}</p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTrackOpen(false)}
                  className="swiss-btn-secondary px-4 py-2 text-[13px]"
                >
                  Cancel
                </button>
                <button type="submit" className="swiss-btn-primary px-5 py-2 text-[13px]">
                  Add note
                </button>
              </div>
            </form>
          </Modal>
        </div>
      </header>

      {isConnected && !loading && !complete && (
        <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-hairline bg-surface p-5">
          <div>
            <p className="text-[15px] font-medium text-ink">
              {status === 'partial' ? 'Partial portfolio' : status === 'stale' ? 'Portfolio balances are stale' : 'Portfolio unavailable'}
            </p>
            <p className="mt-1 text-[13px] text-ink-muted">
              {portfolioQuery.isPaused && 'Waiting for a network connection. '}
              {data?.discoveryIncomplete && 'Desk discovery is incomplete. '}
              {!!data?.failedNotes.length && `${data.failedNotes.length} tracked note balance read${data.failedNotes.length === 1 ? '' : 's'} failed. `}
              {status === 'stale' ? 'Showing the last verified balances.' :
                status === 'partial' ? 'Totals cover the positions shown.' : 'Wallet balances could not be verified.'}
            </p>
          </div>
          <button type="button" className="swiss-btn-secondary px-4 py-2 text-[13px]"
            onClick={refresh} disabled={portfolioQuery.isFetching}>
            {portfolioQuery.isFetching ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}

      {!isConnected ? null : loading ? (
        <div className="mt-8">
          <KpiStripSkeleton columns={2} />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 border border-hairline bg-surface sm:grid-cols-2">
          <div className="border-b border-hairline p-6 sm:border-b-0 sm:border-r">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              {isConnected && !complete ? 'Notes shown' : 'Total mgNOTE balance'}
            </p>
            <p className="mt-2 text-[28px] font-medium tracking-tight text-ink tabular-nums">
              {totalNotesDisplay}
            </p>
          </div>
          <div className="p-6">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              {isConnected && !complete ? 'Debt shown' : 'Total debt'}
            </p>
            <p className="mt-2 text-[28px] font-medium tracking-tight text-ink tabular-nums">
              {totalDebtDisplay}
            </p>
          </div>
        </div>
      )}

      {!isConnected ? (
        <div className="mt-8 flex flex-col items-start justify-between gap-4 border border-hairline bg-surface p-7 sm:flex-row sm:items-center">
          <div>
            <p className="text-[15px] font-medium text-ink">{isDemo ? 'Try redeeming a note' : 'Connect wallet to view balances'}</p>
            <p className="mt-1 text-[13px] text-ink-muted">
              {isDemo ? 'Choose Try with demo wallet above to receive a matured sample note.' : 'Use the wallet you lent or borrowed with on Base.'}
            </p>
          </div>
          {!isDemo && <div className="shrink-0"><WalletSlot primary /></div>}
        </div>
      ) : (
        <>
          <section className="mt-10">
            <h2 className="text-[18px] font-medium tracking-tight text-ink">Lending</h2>
            {loading ? (
              <div className="mt-4">
                <PanelSkeleton heightClass="h-28" label="Loading lending notes" />
              </div>
            ) : !complete && activeLending.length === 0 ? (
              <p className="mt-4 text-[14px] text-ink-muted">Lending balances could not be fully verified.</p>
            ) : activeLending.length === 0 ? (
              <div className="mt-4 flex flex-col items-start justify-between gap-3 border border-hairline bg-surface p-6 sm:flex-row sm:items-center">
                <p className="text-[14px] text-ink-muted">This wallet holds no balances in the tracked notes.</p>
                <Link to="/markets" className="text-[13px] text-accent underline underline-offset-4">
                  Compare lending rates →
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {activeLending.map((note) => {
                  const desk = findDeskForNote(note.noteAddress)
                  const stale = staleNotes.has(note.noteAddress.toLowerCase())
                  return (
                    <article
                      key={note.noteAddress}
                      className="flex flex-col justify-between gap-5 border border-hairline bg-surface p-6 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-[17px] font-medium text-ink">
                            {note.noteToken.symbol} · {note.loanToken.symbol}
                          </h3>
                          {stale && <StatusBadge label={`Last verified at block ${note.blockNumber}`} tone="warning" />}
                          <StatusBadge
                            label={note.isMatured ? 'Matured' : 'Pre-maturity'}
                            tone={note.isMatured ? 'active' : 'muted'}
                          />
                        </div>
                        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3 text-sm tabular-nums">
                          <div>
                            <dt className="text-ink-muted">Balance</dt>
                            <dd>{formatTokenAmount(note.user.noteBalance, note.noteToken.decimals, 6)} {note.noteToken.symbol}</dd>
                          </div>
                          <div>
                            <dt className="text-ink-muted">Estimated redemption</dt>
                            <dd>{formatTokenAmount(note.user.estimatedRedeemAssets, note.loanToken.decimals, 6)} {note.loanToken.symbol}</dd>
                          </div>
                          <div>
                            <dt className="text-ink-muted">Maturity</dt>
                            <dd>{formatDateUtc(note.maturity)}</dd>
                          </div>
                        </dl>
                      </div>

                      {!stale && (note.isMatured ? (
                        <button type="button" onClick={() => setRedeemTarget(note.noteAddress)}
                          className="swiss-btn-primary shrink-0 px-5 py-2 text-[13px]">
                          Redeem
                        </button>
                      ) : desk ? (
                        <Link to={`/desks/${desk.hookAddress}?tab=sell`} className="swiss-btn-primary shrink-0 px-4 py-2 text-[13px]">
                          Exit early
                        </Link>
                      ) : (
                        <span className="text-sm text-ink-muted">{note.isCutoff ? 'Trading closed' : 'No open desk found'}</span>
                      ))}
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-[18px] font-medium tracking-tight text-ink">Borrowing</h2>
            {loading ? (
              <div className="mt-4">
                <PanelSkeleton heightClass="h-28" label="Loading borrowing positions" />
              </div>
            ) : !complete && activeBorrowing.length === 0 ? (
              <p className="mt-4 text-[14px] text-ink-muted">Borrowing positions could not be fully verified.</p>
            ) : activeBorrowing.length === 0 ? (
              <div className="mt-4 flex flex-col items-start justify-between gap-3 border border-hairline bg-surface p-6 sm:flex-row sm:items-center">
                <p className="text-[14px] text-ink-muted">This wallet has no debt or posted collateral in the tracked markets.</p>
                <Link to="/markets?mode=borrow" className="text-[13px] text-accent underline underline-offset-4">
                  Compare borrowing rates →
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {activeBorrowing.map((pos) => (
                  <BorrowPositionCard key={pos.marketId} state={pos} stale={staleNotes.has(pos.noteAddress.toLowerCase())} />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {isConnected && redeemTarget && !staleNotes.has(redeemTarget.toLowerCase()) &&
        activeLending.some(note => isAddressEqual(note.noteAddress, redeemTarget)) && (
        <RedeemNoteModal
          noteAddress={redeemTarget}
          open={Boolean(redeemTarget)}
          onOpenChange={(open) => {
            if (!open) setRedeemTarget(null)
          }}
        />
      )}
    </div>
  )
}

export default PortfolioPage
