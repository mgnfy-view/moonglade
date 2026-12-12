import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RainbowKitProvider, connectorsForWallets, darkTheme, lightTheme } from '@rainbow-me/rainbowkit'
import { injectedWallet, metaMaskWallet, rabbyWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets'
import { MotionConfig } from 'motion/react'
import type { Chain } from 'viem'
import { WagmiProvider, createConfig, http } from 'wagmi'
import { CHAIN } from './lib/contracts'
import { getRuntimeEnvironment } from './lib/environment'
import { EnvironmentProvider } from './theme/EnvironmentProvider'
import { ThemeProvider, useTheme } from './theme/ThemeProvider'

const environment = getRuntimeEnvironment()
const sandboxMode = environment.mode === 'demo'
const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID?.trim() || ''
const connectors = sandboxMode ? [] : connectorsForWallets(
  [
    {
      groupName: 'Wallets',
      wallets: projectId
        ? [metaMaskWallet, rabbyWallet, walletConnectWallet, injectedWallet]
        : [injectedWallet],
    },
  ],
  { appName: 'Moonglade', projectId },
)

const chains: [Chain] = [CHAIN]
const walletConfig = createConfig({
  chains,
  connectors,
  multiInjectedProviderDiscovery: !sandboxMode,
  transports: {
    [CHAIN.id]: http(environment.rpcUrl),
  },
})

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: true } },
})

const rainbowDark = darkTheme({
  accentColor: '#4030de',
  accentColorForeground: '#f2f1f9',
  borderRadius: 'small',
  overlayBlur: 'small',
})
rainbowDark.fonts.body = 'Switzer, Arial, sans-serif'

const rainbowLight = lightTheme({
  accentColor: '#4030de',
  accentColorForeground: '#f2f1f9',
  borderRadius: 'small',
  overlayBlur: 'small',
})
rainbowLight.fonts.body = 'Switzer, Arial, sans-serif'

function RainbowBridge({ children }: { children: ReactNode }) {
  const { theme } = useTheme()
  return (
    <RainbowKitProvider
      theme={theme === 'dark' ? rainbowDark : rainbowLight}
      modalSize="compact"
      initialChain={CHAIN}
      appInfo={{ appName: 'Moonglade' }}
    >
      {children}
    </RainbowKitProvider>
  )
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <WagmiProvider config={walletConfig} reconnectOnMount={!sandboxMode}>
          <QueryClientProvider client={queryClient}>
            <EnvironmentProvider>
              <RainbowBridge>{children}</RainbowBridge>
            </EnvironmentProvider>
          </QueryClientProvider>
        </WagmiProvider>
      </MotionConfig>
    </ThemeProvider>
  )
}
