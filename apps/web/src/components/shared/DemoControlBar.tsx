import { ArrowUpRight, Coins, FlaskConical, RefreshCw, RotateCcw } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useActiveWallet } from '../../hooks/useActiveWallet'
import { useEnvironment } from '../../theme/EnvironmentProvider'

export function DemoControlBar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const {
    isDemo,
    manifest,
    manifestLoading,
    manifestError,
    explorerUrl,
    funding,
    fundError,
    fundResult,
    cooldownSeconds,
    enableDemoWallet,
    disableDemoWallet,
    resetDemoWallet,
    fundWallet,
    refreshManifest,
    switchMode,
  } = useEnvironment()

  const { address, isDemoWallet } = useActiveWallet()

  if (!isDemo) return null

  return (
    <section
      aria-label="Demo sandbox controls"
      className="border-b border-hairline bg-surface/85 text-xs text-ink"
    >
      <div className="mx-auto flex max-w-[var(--container-max)] flex-wrap items-center justify-between gap-3 px-[var(--page-gutter)] py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
            <FlaskConical size={12} aria-hidden="true" />
            <span>Demo Sandbox · Base Fork</span>
          </span>

          {manifestLoading ? (
            <span className="text-ink-muted">Loading sandbox fixtures…</span>
          ) : manifestError ? (
            <span className="inline-flex items-center gap-2 text-danger">
              <span>{manifestError}</span>
              <button
                type="button"
                onClick={() => void refreshManifest()}
                className="inline-flex items-center gap-1 underline hover:text-ink"
              >
                <RefreshCw size={11} aria-hidden="true" />
                Retry
              </button>
            </span>
          ) : manifest ? (
            <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
              <Link
                to={`/desks/${manifest.deskA.hook}`}
                className="underline decoration-hairline-strong underline-offset-4 transition-colors hover:text-ink"
              >
                Active desk
              </Link>
              <Link
                to="/portfolio"
                className="underline decoration-hairline-strong underline-offset-4 transition-colors hover:text-ink"
              >
                Redeem matured note
              </Link>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!address ? (
            <button
              type="button"
              onClick={() => void enableDemoWallet(true)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[var(--radius-xs)] bg-ink px-3 py-1 font-medium text-canvas transition-colors hover:bg-accent hover:text-accent-on"
            >
              <FlaskConical size={13} aria-hidden="true" />
              <span>Try with demo wallet</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={funding || cooldownSeconds > 0}
                onClick={() => void fundWallet(address)}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[var(--radius-xs)] border border-accent/50 bg-accent-soft px-2.5 py-1 font-medium text-ink transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Coins size={13} aria-hidden="true" className="text-accent" />
                <span className="tabular-nums">
                  {funding
                    ? 'Sending funds…'
                    : cooldownSeconds > 0
                      ? `Faucet (${cooldownSeconds}s)`
                      : 'Get demo funds'}
                </span>
              </button>

              {isDemoWallet && (
                <>
                  <button
                    type="button"
                    disabled={funding}
                    onClick={() => void resetDemoWallet()}
                    title="Generate a fresh demo wallet and fund it"
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--radius-xs)] border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-60"
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <span>New wallet</span>
                  </button>
                  <button
                    type="button"
                    onClick={disableDemoWallet}
                    className="inline-flex min-h-[32px] items-center rounded-[var(--radius-xs)] border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink"
                  >
                    Use browser wallet
                  </button>
                </>
              )}
            </>
          )}

          <a
            href={explorerUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--radius-xs)] border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
          >
            <span>Otterscan</span>
            <ArrowUpRight size={12} aria-hidden="true" />
          </a>

          <button
            type="button"
            onClick={() => {
              switchMode('mainnet')
              if (pathname.startsWith('/desks/')) {
                navigate('/markets', { replace: true })
              } else if (pathname.startsWith('/maker/desks/')) {
                navigate('/maker', { replace: true })
              }
            }}
            className="inline-flex min-h-[32px] items-center rounded-[var(--radius-xs)] border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink"
          >
            Base Mainnet
          </button>
        </div>
      </div>

      {(fundError || fundResult) && (
        <div className="border-t border-hairline bg-canvas/60">
          <div className="mx-auto max-w-[var(--container-max)] px-[var(--page-gutter)] py-1.5 text-[11px]">
            {fundError ? (
              <span className="text-danger">{fundError}</span>
            ) : fundResult ? (
              <span className="tabular-nums text-success">
                Funded {fundResult.amounts.eth} ETH · {fundResult.amounts.usdc} USDC ·{' '}
                {fundResult.amounts.weth} WETH
                {Number(fundResult.amounts.maturedNote) > 0
                  ? ` · ${fundResult.amounts.maturedNote} matured mgNOTE`
                  : ''}{' '}
                to{' '}
                <code className="font-mono">
                  {fundResult.recipient.slice(0, 6)}…{fundResult.recipient.slice(-4)}
                </code>
              </span>
            ) : null}
          </div>
        </div>
      )}
    </section>
  )
}
