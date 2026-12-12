import { ConnectButton } from '@rainbow-me/rainbowkit'
import { Wallet } from 'lucide-react'
import { useEnvironment } from '../../theme/EnvironmentProvider'

export function WalletSlot({
  primary = false,
  compact = false,
}: {
  primary?: boolean
  compact?: boolean
}) {
  const { isDemo, manifest, demoAccountAddress, setWidgetOpen } = useEnvironment()

  if (isDemo && (!manifest || demoAccountAddress)) return null

  if (isDemo) {
    return <button type="button" onClick={() => setWidgetOpen(true)} className={primary ? 'swiss-btn-primary w-full' : 'swiss-btn-secondary'}>Try with demo wallet</button>
  }

  return (
    <ConnectButton.Custom>
      {({ account, chain, mounted, openAccountModal, openChainModal, openConnectModal }) => {
        const connected = Boolean(mounted && account && chain)

        const label = !connected
          ? 'Connect wallet'
          : chain?.unsupported
            ? 'Switch network'
            : account?.displayName ?? 'Wallet'

        return (
          <button
            type="button"
            className={
              primary
                ? 'swiss-btn-primary w-full justify-center'
                : `inline-flex min-h-[40px] max-w-[220px] min-w-0 items-center justify-center gap-2 rounded-[var(--radius-xs)] border border-hairline-strong bg-transparent text-[13px] font-medium whitespace-nowrap text-ink transition-colors hover:border-accent hover:bg-accent-soft ${
                    compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2'
                  }`
            }
            onClick={
              !connected
                ? openConnectModal
                : chain?.unsupported
                  ? openChainModal
                  : openAccountModal
            }
          >
            <Wallet size={15} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        )
      }}
    </ConnectButton.Custom>
  )
}
