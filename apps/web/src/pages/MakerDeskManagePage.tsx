import { TokenIcon } from '../components/shared/TokenIcon'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatUnits, type Address } from 'viem'
import { DeskActivity } from '../components/shared/DeskActivity'
import { StatusBadge } from '../components/shared/StatusBadge'
import { TxReceiptModal } from '../components/shared/TxReceiptModal'
import { KpiStripSkeleton, PanelSkeleton } from '../components/ui/Skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/Tabs'
import { DeskOverviewTab } from '../features/maker/components/DeskOverviewTab'
import { DeskReconfigureTab } from '../features/maker/components/DeskReconfigureTab'
import { DeskUnwindTab } from '../features/maker/components/DeskUnwindTab'
import { useMakerDeskOps, type ReconfigureInputs } from '../hooks/useMakerDeskOps'
import { DEFAULT_DESK_HOOK, WAD } from '../lib/contracts'
import { formatDateUtc, formatTokenAmount, shortAddress } from '../lib/curve'

type ManageTab = 'overview' | 'pricing' | 'unwind'

export function MakerDeskManagePage() {
  const { hookAddress: hookParam } = useParams()
  const hookAddress = (hookParam ?? DEFAULT_DESK_HOOK) as Address
  const ops = useMakerDeskOps(hookAddress)
  const snap = ops.snap

  const [tab, setTab] = useState<ManageTab>('overview')
  const [initializedFor, setInitializedFor] = useState<string>('')

  const [form, setForm] = useState<ReconfigureInputs>({
    sensitivity: '0.1',
    rateFloorPct: '0.5',
    feeBps: '30',
    virtualLoan: '100',
    virtualNote: '110',
    collateralIndex: 0,
    maxDebt: '100',
    maxCollateral: '1',
    targetUtilizationPct: '80',
    maxMintFront: '100',
    maxBurnCost: '5',
    autoBurn: true,
  })

  const [withdrawColIndex, setWithdrawColIndex] = useState(0)

  if (snap && initializedFor !== snap.hookAddress) {
    const loanDec = snap.loanToken.decimals
    const noteDec = snap.noteToken.decimals
    const collDec = snap.collateralToken.decimals
    setInitializedFor(snap.hookAddress)
    setWithdrawColIndex(snap.selectedCollateralIndex)
    setForm({
      sensitivity: snap.yieldSpaceParams
        ? formatUnits(snap.yieldSpaceParams.sensitivity, 18)
        : '0.1',
      rateFloorPct: snap.yieldSpaceParams
        ? ((Number(snap.yieldSpaceParams.rateFloor) / Number(WAD)) * 100).toFixed(2)
        : '0.5',
      feeBps: String(snap.desk.feeBps),
      virtualLoan: formatUnits(snap.budgets.cashBudget, loanDec),
      virtualNote: formatUnits(snap.budgets.noteBudget, noteDec),
      collateralIndex: snap.selectedCollateralIndex,
      maxDebt: formatUnits(snap.riskConfig.maxDebt, loanDec),
      maxCollateral: formatUnits(snap.riskConfig.maxCollateral, collDec),
      targetUtilizationPct: ((Number(snap.riskConfig.targetUtilization) / Number(WAD)) * 100).toFixed(0),
      maxMintFront: formatUnits(snap.riskConfig.maxMintFront, loanDec),
      maxBurnCost: formatUnits(snap.riskConfig.maxBurnCost, loanDec),
      autoBurn: snap.riskConfig.autoBurn,
    })
  }

  return (
    <div className="mx-auto max-w-[820px] px-4 py-7 sm:px-6 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/maker"
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted transition-colors hover:text-ink"
        >
          <span aria-hidden="true">←</span>
          Make markets
        </Link>
        {snap && (
          <Link to={`/desks/${snap.hookAddress}`} className="text-[13px] text-link">
            View quotes →
          </Link>
        )}
      </div>

      {ops.isLoading ? (
        <div className="space-y-6">
          <KpiStripSkeleton columns={3} />
          <PanelSkeleton heightClass="h-64" label="Loading desk operations" />
        </div>
      ) : ops.queryError || !snap ? (
        <div className="flex flex-col items-start justify-between gap-4 border border-hairline bg-surface p-8 sm:flex-row sm:items-center">
          <div>
            <p className="text-[15px] text-ink">Could not load this desk.</p>
            <p className="mt-1 text-[13px] text-ink-muted">
              {ops.queryError ?? 'Unknown desk address.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void ops.refreshAll()}
            className="swiss-btn-secondary px-4 py-2 text-[13px]"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <header className="border-b border-hairline pb-6">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[32px] font-medium tracking-[-0.02em] text-ink">
                <TokenIcon address={snap.loanToken.address} /> {snap.loanToken.symbol} · <TokenIcon address={snap.collateralToken.address} /> {snap.collateralToken.symbol}
              </h1>
              {snap.desk.isMatured ? (
                <StatusBadge label="Matured" tone="muted" />
              ) : snap.desk.isCutoff ? (
                <StatusBadge label="24h cutoff" tone="warning" />
              ) : snap.desk.open ? (
                <StatusBadge label="Open" tone="active" />
              ) : (
                <StatusBadge label="Paused" tone="danger" />
              )}
            </div>
            <p className="mt-1.5 font-mono text-[12px] text-ink-muted">
              Matures {formatDateUtc(snap.desk.maturity)} · Desk {shortAddress(snap.hookAddress)} · Maker {shortAddress(snap.maker)}
            </p>
          </header>

          {ops.siblingDesks.length > 0 && (
            <div className="mt-6 border border-hairline bg-surface px-5 py-3.5 text-[13px] text-ink-muted">
              This wallet shares debt and collateral across{' '}
              <strong className="font-medium text-ink">{ops.siblingDesks.length + 1} desks</strong>.
            </div>
          )}

          <div className="mt-6 grid grid-cols-2 border border-hairline bg-surface sm:grid-cols-3">
            <div className="min-w-0 border-b border-hairline p-4 sm:border-b-0 sm:border-r">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Shared debt</p>
              <p className="mt-1.5 break-words text-[18px] sm:text-[24px] font-medium text-ink tabular-nums">
                {formatTokenAmount(snap.makerPosition.debt, snap.loanToken.decimals, 2)}{' '}
                {snap.loanToken.symbol}
              </p>
            </div>
            <div className="min-w-0 border-b border-hairline p-4 sm:border-b-0 sm:border-r">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                Posted collateral
              </p>
              <p className="mt-1.5 break-words text-[18px] sm:text-[24px] font-medium text-ink tabular-nums">
                {formatTokenAmount(snap.makerPosition.postedCollateral, snap.collateralToken.decimals, 4)}{' '}
                {snap.collateralToken.symbol}
              </p>
            </div>
            <div className="col-span-2 p-4 sm:col-span-1">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                Cash and note budgets
              </p>
              <p className="mt-1.5 text-[15px] font-medium text-ink tabular-nums">
                {formatTokenAmount(snap.budgets.cashBudget, snap.loanToken.decimals, 2)}{' '}
                {snap.loanToken.symbol} /{' '}
                {formatTokenAmount(snap.budgets.noteBudget, snap.noteToken.decimals, 2)}{' '}
                {snap.noteToken.symbol}
              </p>
            </div>
          </div>

          {ops.reconfiguration && tab !== 'pricing' && (
            <button type="button" className="swiss-btn-secondary mt-6 px-4 py-2 text-[13px]" onClick={() => setTab('pricing')}>
              Review saved pricing update →
            </button>
          )}

          <div className="mt-8 border border-hairline bg-surface">
            <Tabs value={tab} onValueChange={(v) => setTab(v as ManageTab)}>
              <TabsList aria-label="Desk management tabs" className="grid-cols-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="pricing">Pricing & limits</TabsTrigger>
                <TabsTrigger value="unwind">Close desk</TabsTrigger>
              </TabsList>

              <div className="p-6 sm:p-8">
                <TabsContent value="overview" className="outline-none">
                  <DeskOverviewTab snap={snap} />
                </TabsContent>
                <TabsContent value="pricing" className="outline-none">
                  <DeskReconfigureTab snap={snap} ops={ops} form={form} setForm={setForm} />
                </TabsContent>
                <TabsContent value="unwind" className="outline-none">
                  <DeskUnwindTab
                    snap={snap}
                    ops={ops}
                    withdrawColIndex={withdrawColIndex}
                    setWithdrawColIndex={setWithdrawColIndex}
                  />
                </TabsContent>

                {(ops.error || ops.status) && (
                  <p
                    className={`mt-5 border-t border-hairline pt-4 text-[12px] ${
                      ops.error ? 'text-[var(--color-danger)]' : 'text-ink-muted'
                    }`}
                  >
                    {ops.error ?? ops.status}
                  </p>
                )}
              </div>
            </Tabs>
          </div>
        </>
      )}

      {snap && <DeskActivity desk={snap} history={ops.history}/>}
      <TxReceiptModal receipt={ops.receiptModal} onDismiss={ops.dismissReceipt} />
    </div>
  )
}

export default MakerDeskManagePage
