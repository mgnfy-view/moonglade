import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RainbowKitProvider, connectorsForWallets, darkTheme, lightTheme } from '@rainbow-me/rainbowkit'
import { injectedWallet, metaMaskWallet, rabbyWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets'
import { MotionConfig } from 'motion/react'
import { WagmiProvider, createConfig, http } from 'wagmi'
import { mock } from 'wagmi/connectors'
import { CHAIN, LOCAL_FORK, RPC_URL } from './lib/contracts'
import { getRuntimeEnvironment } from './lib/environment'
import { EnvironmentProvider } from './theme/EnvironmentProvider'
import { ThemeProvider, useTheme } from './theme/ThemeProvider'

const sandboxMode = getRuntimeEnvironment().mode === 'demo'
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

export const walletConfig = createConfig({
  chains: [CHAIN],
  connectors: LOCAL_FORK ? [mock({accounts:['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266']}), ...connectors] : connectors,
  multiInjectedProviderDiscovery: !sandboxMode,
  transports: {
    [CHAIN.id]: http(RPC_URL),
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
