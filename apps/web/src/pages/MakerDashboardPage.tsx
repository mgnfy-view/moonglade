import { useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { isAddress, isAddressEqual, type Address } from 'viem'
import { useActiveWallet } from '../hooks/useActiveWallet'
import { StatusBadge } from '../components/shared/StatusBadge'
import { ConfirmActionDialog } from '../components/ui/ConfirmActionDialog'
import { Modal } from '../components/ui/Modal'
import { KpiStripSkeleton, PanelSkeleton } from '../components/ui/Skeleton'
import { formatDateUtc, formatTokenAmount, formatTokenTotals, shortAddress } from '../lib/curve'
import { queryKeys } from '../lib/queryKeys'
import { useEnvironment } from '../theme/EnvironmentProvider'
import {
  aggregateMakerExposure,
  deleteWizardDraft,
  discoverAllDesks,
  getWizardDrafts,
  registerKnownDeskAddress,
  type DeskSnapshot,
  type MakerWizardDraft,
} from '../lib/desks'

function DeskRow({ desk, owned }: { desk: DeskSnapshot; owned: boolean }) {
  return (
    <article className="flex flex-col justify-between gap-5 border border-hairline bg-surface p-6 md:flex-row md:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-[18px] font-medium tracking-tight text-ink">
            {desk.loanToken.symbol} · {desk.collateralToken.symbol}
          </h3>
          {desk.desk.isMatured ? (
            <StatusBadge label="Matured" tone="muted" />
          ) : desk.desk.isCutoff ? (
            <StatusBadge label="24h cutoff" tone="warning" />
          ) : desk.desk.open ? (
            <StatusBadge label="Open" tone="active" />
          ) : (
            <StatusBadge label="Paused" tone="danger" />
          )}
          {owned && <StatusBadge label="Your desk" tone="accent" />}
        </div>

        <p className="mt-1.5 font-mono text-[11px] text-ink-muted">
          Hook {shortAddress(desk.hookAddress)} · Maker {shortAddress(desk.maker)} · Matures{' '}
          {formatDateUtc(desk.desk.maturity)}
        </p>

        <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-[13px] tabular-nums">
          <span>
            <span className="text-ink-muted">Rate </span>
            <strong className="font-medium text-ink">
              {desk.desk.rate > 0 ? `${desk.desk.rate.toFixed(2)}%` : '—'}
            </strong>
          </span>
          <span>
            <span className="text-ink-muted">Fee </span>
            <strong className="font-medium text-ink">{(desk.desk.feeBps / 100).toFixed(2)}%</strong>
          </span>
          <span>
            <span className="text-ink-muted">Cash budget </span>
            <strong className="font-medium text-ink">
              {formatTokenAmount(desk.budgets.cashBudget, desk.loanToken.decimals, 2)}{' '}
              {desk.loanToken.symbol}
            </strong>
          </span>
          <span>
            <span className="text-ink-muted">Note budget </span>
            <strong className="font-medium text-ink">
              {formatTokenAmount(desk.budgets.noteBudget, desk.noteToken.decimals, 2)}{' '}
              {desk.noteToken.symbol}
            </strong>
          </span>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Link
          to={`/desks/${desk.hookAddress}`}
          className="swiss-btn-secondary px-4 py-2 text-[13px]"
        >
          Trade view
        </Link>
        <Link
          to={`/maker/desks/${desk.hookAddress}`}
          className="swiss-btn-primary px-4 py-2 text-[13px]"
        >
          Manage desk →
        </Link>
      </div>
    </article>
  )
}

export function MakerDashboardPage() {
  const { address, isConnected } = useActiveWallet()
  const { isDemo, manifest } = useEnvironment()
  const queryClient = useQueryClient()
  const [importOpen, setImportOpen] = useState(false)
  const [importAddress, setImportAddress] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [draftVersion, setDraftVersion] = useState(0)
  const [discardTarget, setDiscardTarget] = useState<MakerWizardDraft | null>(null)

  const discovery = useQuery({
    queryKey: queryKeys.desks.all(),
    queryFn: discoverAllDesks,
    enabled: !isDemo || Boolean(manifest),
    staleTime: 15_000,
    refetchInterval: 30_000,
  })

  const desks = useMemo(() => discovery.data?.desks ?? [], [discovery.data?.desks])
  const drafts = useMemo(() => {
    void draftVersion
    return getWizardDrafts()
  }, [draftVersion])

  const ownedDesks = useMemo(
    () => (address ? desks.filter((d) => isAddressEqual(d.maker, address)) : []),
    [desks, address],
  )

  const relevantDesksForExposure = isConnected ? ownedDesks : desks
  const exposures = useMemo(
    () => aggregateMakerExposure(relevantDesksForExposure),
    [relevantDesksForExposure],
  )

  const debtSummary = formatTokenTotals(exposures.map(e => ({ token: e.loanToken, amount: e.debt })))
  const collateralSummary = formatTokenTotals(exposures.flatMap(e => {
    const desk = e.desks[0]
    return desk.collateralOptions.map(c => ({ token: c.token, amount: desk.makerPosition.allCollaterals[c.index] ?? 0n }))
  }))

  function handleImportDesk(event: FormEvent) {
    event.preventDefault()
    const trimmed = importAddress.trim()
    if (!isAddress(trimmed)) {
      setImportError('Enter a valid 0x desk hook address.')
      return
    }
    registerKnownDeskAddress(trimmed as Address)
    setImportAddress('')
    setImportError(null)
    setImportOpen(false)
    void queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() })
  }

  return (
    <div className="mx-auto max-w-[960px] px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-6 border-b border-hairline pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            Liquidity desks · {isDemo ? 'Base Fork (Demo)' : 'Base'}
          </p>
          <h1 className="mt-2 text-[34px] font-medium leading-[1.08] tracking-[-0.025em] text-ink sm:text-[42px]">
            Make markets.
          </h1>
          <p className="mt-2.5 max-w-[56ch] text-[15px] leading-[1.55] text-ink-muted">
            Deploy custom YieldSpace swap curves backed by shared Morpho Midnight credit and
            manage active desks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void discovery.refetch()}
            aria-label="Refresh maker desks"
            className="swiss-btn-secondary px-3 py-2 text-[13px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${discovery.isFetching ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="swiss-btn-secondary px-4 py-2 text-[13px]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
            Import desk
          </button>

          <Modal
            open={importOpen}
            onOpenChange={setImportOpen}
            title="Import existing desk"
            description="Enter any MoongladeDeskHook address deployed on Base."
          >
            <form onSubmit={handleImportDesk} className="space-y-4">
              <div>
                <label
                  htmlFor="import-desk-address"
                  className="block font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted"
                >
                  Desk hook address
                </label>
                <input
                  id="import-desk-address"
                  type="text"
                  value={importAddress}
                  onChange={(e) => {
                    setImportAddress(e.target.value)
                    setImportError(null)
                  }}
                  placeholder="0x..."
                  className="mt-2 h-11 w-full border border-hairline bg-canvas px-3 font-mono text-[13px] text-ink outline-none focus:border-ink"
                />
                {importError && (
                  <p className="mt-2 text-[12px] text-[var(--color-danger)]">{importError}</p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="swiss-btn-secondary px-4 py-2 text-[13px]"
                >
                  Cancel
                </button>
                <button type="submit" className="swiss-btn-primary px-5 py-2 text-[13px]">
                  Import desk
                </button>
              </div>
            </form>
          </Modal>

          <Link to="/maker/new" className="swiss-btn-primary px-5 py-2 text-[13px]">
            Launch desk →
          </Link>
        </div>
      </header>

      {discovery.isLoading ? (
        <div className="mt-8">
          <KpiStripSkeleton columns={3} />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 border border-hairline bg-surface sm:grid-cols-3">
          <div className="border-b border-hairline p-6 sm:border-b-0 sm:border-r">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              {isConnected ? 'Your tracked desks' : 'Tracked desks'}
            </p>
            <p className="mt-2 text-[28px] font-medium tracking-tight text-ink tabular-nums">
              {isConnected ? `${ownedDesks.length} / ${desks.length}` : desks.length}
            </p>
          </div>
          <div className="border-b border-hairline p-6 sm:border-b-0 sm:border-r">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Shared debt</p>
            <p className="mt-2 text-[28px] font-medium tracking-tight text-ink tabular-nums">
              {debtSummary}
            </p>
          </div>
          <div className="p-6">
            <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              Posted collateral
            </p>
            <p className="mt-2 text-[28px] font-medium tracking-tight text-ink tabular-nums">
              {collateralSummary}
            </p>
          </div>
        </div>
      )}

      {drafts.length > 0 && (
        <section className="mt-8 border border-hairline bg-surface p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
            Resumable drafts
          </p>
          <div className="mt-3 divide-y divide-hairline">
            {drafts.map((draft) => (
              <div
                key={draft.id}
                className="flex flex-col justify-between gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
              >
                <div className="text-[13px] text-ink">
                  Market {shortAddress(draft.marketId)}{' '}
                  {draft.hookAddress && (
                    <span className="font-mono text-[12px] text-ink-muted">
                      · Hook {shortAddress(draft.hookAddress)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <Link
                    to={`/maker/new?draft=${draft.id}`}
                    className="text-[13px] font-medium text-accent hover:underline"
                  >
                    Continue setup →
                  </Link>
                  <button
                    type="button"
                    aria-label="Discard draft"
                    onClick={() => setDiscardTarget(draft)}
                    className="p-1 text-ink-muted hover:text-ink"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-medium tracking-tight text-ink">
            {isConnected && ownedDesks.length > 0 ? 'Your desks & tracked desks' : 'Tracked desks'}
          </h2>
        </div>

        {discovery.isLoading ? (
          <PanelSkeleton heightClass="h-36" label="Loading tracked desks" />
        ) : desks.length === 0 ? (
          <div className="border border-hairline bg-surface p-7">
            <p className="text-[14px] text-ink-muted">No desks tracked yet.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {desks.map((desk) => (
              <DeskRow
                key={desk.hookAddress}
                desk={desk}
                owned={Boolean(address && isAddressEqual(desk.maker, address))}
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmActionDialog
        open={discardTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDiscardTarget(null)
        }}
        tone={discardTarget?.hookAddress ? 'warning' : 'danger'}
        title="Discard setup draft?"
        description="Removes locally saved wizard parameters for this desk launch."
        rows={
          discardTarget
            ? [
                { label: 'Market', value: shortAddress(discardTarget.marketId) },
                ...(discardTarget.hookAddress
                  ? [{ label: 'Deployed hook', value: shortAddress(discardTarget.hookAddress) }]
                  : []),
              ]
            : undefined
        }
        warningNote={
          discardTarget?.hookAddress
            ? 'A MoongladeDeskHook contract is already deployed on chain; discarding this draft only clears local wizard storage.'
            : undefined
        }
        confirmLabel="Discard draft"
        onConfirm={() => {
          if (!discardTarget) return
          deleteWizardDraft(discardTarget.id)
          setDraftVersion((v) => v + 1)
          setDiscardTarget(null)
        }}
      />
    </div>
  )
}

export default MakerDashboardPage

