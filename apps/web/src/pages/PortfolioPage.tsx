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
import { CHAIN } from '../lib/contracts'
import { formatDateUtc, formatTokenAmount, formatTokenTotals } from '../lib/curve'
import {
  discoverAllDesks,
  getKnownNoteAddresses,
  loadNoteRedemptionState,
  registerKnownNoteAddress,
  type DeskSnapshot,
  type NotePositionState,
} from '../lib/desks'
import { queryKeys } from '../lib/queryKeys'
import { useEnvironment } from '../theme/EnvironmentProvider'


export function PortfolioPage() {
  const { address, isConnected } = useActiveWallet()
  const { isDemo, manifest } = useEnvironment()
  const queryClient = useQueryClient()
  const [trackOpen, setTrackOpen] = useState(false)
  const [trackAddress, setTrackAddress] = useState('')
  const [trackError, setTrackError] = useState<string | null>(null)
  const [redeemTarget, setRedeemTarget] = useState<Address | null>(null)

  const portfolioQuery = useQuery({
    queryKey: queryKeys.portfolio.positions(address),
    queryFn: async () => {
      const { desks } = await discoverAllDesks()
      const knownNotes = getKnownNoteAddresses()
      const settled = await Promise.allSettled(
        knownNotes.map((noteAddr) => loadNoteRedemptionState(noteAddr, address)),
      )
      const notes = settled
        .filter((r): r is PromiseFulfilledResult<NotePositionState> => r.status === 'fulfilled')
        .map((r) => r.value)
      return { desks, notes }
    },
    enabled: !isDemo || Boolean(manifest),
    staleTime: 15_000,
    refetchInterval: 30_000,
  })

  const desks = useMemo(() => portfolioQuery.data?.desks ?? [], [portfolioQuery.data?.desks])
  const notes = useMemo(() => portfolioQuery.data?.notes ?? [], [portfolioQuery.data?.notes])

  const activeLending = useMemo(
    () => notes.filter((n) => n.user.noteBalance > 0n),
    [notes],
  )

  const activeBorrowing = useMemo(() => {
    const seenMarkets = new Set<string>()
    return notes.filter((n) => {
      const hasDebtOrCol =
        n.user.debt > 0n || n.user.postedCollaterals.some((amount) => amount > 0n)
      if (!hasDebtOrCol) return false
      const key = n.marketId.toLowerCase()
      if (seenMarkets.has(key)) return false
      seenMarkets.add(key)
      return true
    })
  }, [notes])

  const totalNotesDisplay = isConnected ? formatTokenTotals(activeLending.map(n => ({token: n.noteToken, amount: n.user.noteBalance}))) : '—'
  const totalDebtDisplay = isConnected ? formatTokenTotals(activeBorrowing.map(n => ({token: n.loanToken, amount: n.user.debt}))) : '—'

  function findDeskForNote(noteAddress: Address): DeskSnapshot | undefined {
    return desks.find((d) => isAddressEqual(d.noteAddress, noteAddress))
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
    <div className="mx-auto max-w-[920px] px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-6 border-b border-hairline pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            Portfolio · {isDemo ? 'Base Fork (Demo)' : 'Base'}
          </p>
          <h1 className="mt-2 text-[34px] font-medium leading-[1.08] tracking-[-0.025em] text-ink sm:text-[42px]">
            Your positions.
          </h1>
          <p className="mt-2.5 max-w-[54ch] text-[15px] leading-[1.55] text-ink-muted">
            Redeem matured lending notes, exit early on open desks, or repay debt and withdraw
            collateral.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void portfolioQuery.refetch()}
            aria-label="Refresh portfolio"
            className="swiss-btn-secondary px-3 py-2 text-[13px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${portfolioQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>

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

      {portfolioQuery.isLoading ? (
        <div className="mt-8">
          <KpiStripSkeleton columns={2} />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 border border-hairline bg-surface sm:grid-cols-2">
          <div className="border-b border-hairline p-6 sm:border-b-0 sm:border-r">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              Total mgNOTE balance
            </p>
            <p className="mt-2 text-[28px] font-medium tracking-tight text-ink tabular-nums">
              {totalNotesDisplay}
            </p>
          </div>
          <div className="p-6">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              Total borrow debt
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
            <p className="text-[15px] font-medium text-ink">Connect wallet to view balances</p>
            <p className="mt-1 text-[13px] text-ink-muted">
              Balances, redeemable notes, and Midnight debt load directly from{' '}
              {isDemo ? 'the Base fork sandbox' : CHAIN.name}.
            </p>
          </div>
          <WalletSlot primary />
        </div>
      ) : (
        <>
          <section className="mt-10">
            <h2 className="text-[18px] font-medium tracking-tight text-ink">Lending notes</h2>
            {portfolioQuery.isLoading ? (
              <div className="mt-4">
                <PanelSkeleton heightClass="h-28" label="Loading lending notes" />
              </div>
            ) : activeLending.length === 0 ? (
              <div className="mt-4 flex flex-col items-start justify-between gap-3 border border-hairline bg-surface p-6 sm:flex-row sm:items-center">
                <p className="text-[14px] text-ink-muted">No note balances held in this wallet.</p>
                <Link to="/markets" className="text-[13px] text-accent underline underline-offset-4">
                  Explore live desks →
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {activeLending.map((note) => {
                  const desk = findDeskForNote(note.noteAddress)
                  return (
                    <article
                      key={note.noteAddress}
                      className="flex flex-col justify-between gap-5 border border-hairline bg-surface p-6 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h3 className="text-[17px] font-medium text-ink">
                            {note.noteToken.symbol} · {note.loanToken.symbol}
                          </h3>
                          <StatusBadge
                            label={note.isMatured ? 'Matured' : 'Pre-maturity'}
                            tone={note.isMatured ? 'active' : 'muted'}
                          />
                        </div>
                        <p className="mt-1 text-[13px] text-ink-muted tabular-nums">
                          Balance:{' '}
                          <strong className="font-medium text-ink">
                            {formatTokenAmount(note.user.noteBalance, note.noteToken.decimals, 4)}{' '}
                            {note.noteToken.symbol}
                          </strong>{' '}
                          · Est. payout:{' '}
                          {formatTokenAmount(
                            note.user.estimatedRedeemAssets,
                            note.loanToken.decimals,
                            2,
                          )}{' '}
                          {note.loanToken.symbol} · Matures {formatDateUtc(note.maturity)}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        {desk && !desk.desk.isCutoff && desk.desk.open && (
                          <Link
                            to={`/desks/${desk.hookAddress}?tab=sell`}
                            className={
                              note.isMatured
                                ? 'swiss-btn-secondary px-4 py-2 text-[13px]'
                                : 'swiss-btn-primary px-4 py-2 text-[13px]'
                            }
                          >
                            Exit early
                          </Link>
                        )}
                        <button
                          type="button"
                          disabled={!note.isMatured}
                          title={
                            note.isMatured
                              ? 'Redeem matured notes for loan tokens'
                              : `Redemption opens after maturity (${formatDateUtc(note.maturity)})`
                          }
                          onClick={() => setRedeemTarget(note.noteAddress)}
                          className={
                            note.isMatured
                              ? 'swiss-btn-primary px-5 py-2 text-[13px]'
                              : 'swiss-btn-secondary px-4 py-2 text-[13px] disabled:cursor-not-allowed disabled:opacity-45'
                          }
                        >
                          Redeem
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-[18px] font-medium tracking-tight text-ink">Borrowing positions</h2>
            {portfolioQuery.isLoading ? (
              <div className="mt-4">
                <PanelSkeleton heightClass="h-28" label="Loading borrowing positions" />
              </div>
            ) : activeBorrowing.length === 0 ? (
              <div className="mt-4 flex flex-col items-start justify-between gap-3 border border-hairline bg-surface p-6 sm:flex-row sm:items-center">
                <p className="text-[14px] text-ink-muted">No active debt or posted collateral.</p>
                <Link to="/markets" className="text-[13px] text-accent underline underline-offset-4">
                  Borrow on a desk →
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {activeBorrowing.map((pos) => (
                  <BorrowPositionCard key={pos.marketId} state={pos} />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {redeemTarget && (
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
