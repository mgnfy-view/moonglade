import { ArrowUpRight, Coins, FlaskConical, RotateCcw } from 'lucide-react'
import { useActiveWallet } from '../../hooks/useActiveWallet'
import { CHAIN, LOCAL_FORK } from '../../lib/contracts'
import { useEnvironment } from '../../theme/EnvironmentProvider'

export function DemoControlBar() {
  const {
    isDemo,
    manifest,
    explorerUrl,
    funding,
    fundError,
    fundResult,
    cooldownSeconds,
    enableDemoWallet,
    disableDemoWallet,
    resetDemoWallet,
    fundWallet,
  } = useEnvironment()

  const { address, isDemoWallet } = useActiveWallet()

  if (!isDemo || !manifest) return null

  return (
    <section
      aria-label="Demo sandbox controls"
      className="border-b border-hairline bg-surface/85 text-xs text-ink"
    >
      <div className="mx-auto flex max-w-[var(--container-max)] flex-wrap items-center justify-between gap-2 px-[var(--page-gutter)] py-2">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
            <FlaskConical size={12} aria-hidden="true" />
            <span>{LOCAL_FORK ? `Demo · Chain ${CHAIN.id}` : 'Demo · Test funds'}</span>
          </span>

          {address && <span className="tabular-nums">{address.slice(0, 6)}…{address.slice(-4)}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!address ? (
            <button
              type="button"
              onClick={() => void enableDemoWallet(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-xs)] bg-ink px-3 py-1 font-medium text-canvas transition-colors hover:bg-accent hover:text-accent-on"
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
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-xs)] border border-accent/50 bg-accent-soft px-2.5 py-1 font-medium text-ink transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Coins size={13} aria-hidden="true" className="text-accent" />
                <span className="tabular-nums">
                  {funding
                    ? 'Sending funds…'
                    : cooldownSeconds > 0
                      ? `Get funds in ${cooldownSeconds}s`
                      : 'Get demo funds'}
                </span>
              </button>

              {isDemoWallet && (
                <details className="relative">
                  <summary className="cursor-pointer py-2 font-medium">Wallet options</summary>
                  <div className="absolute right-0 z-20 grid w-48 gap-2 border border-hairline bg-canvas p-2">
                    <button
                      type="button"
                      disabled={funding}
                      onClick={() => void resetDemoWallet()}
                      title="Generate a fresh demo wallet and fund it"
                      className="inline-flex min-h-10 items-center gap-1 rounded-[var(--radius-xs)] border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-60"
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      <span>New wallet</span>
                    </button>
                    <button
                      type="button"
                      onClick={disableDemoWallet}
                      className="inline-flex min-h-10 items-center rounded-[var(--radius-xs)] border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink"
                    >
                      Disconnect demo wallet
                    </button>
                  </div>
                </details>
              )}
            </>
          )}

          {explorerUrl && (
            <a
              href={explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-1 rounded-[var(--radius-xs)] border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
            >
              <span>Otterscan</span>
              <ArrowUpRight size={12} aria-hidden="true" />
            </a>
          )}

        </div>
      </div>

      {address && !funding && !fundResult && !fundError && cooldownSeconds > 0 && (
        <p role="status" className="page-frame pb-2 text-ink-secondary">Test funds are on cooldown. Choose Get demo funds when the timer ends.</p>
      )}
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
