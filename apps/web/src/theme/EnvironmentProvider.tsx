import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isHex, type Address, type Hex, type WalletClient } from 'viem'
import { generatePrivateKey } from 'viem/accounts'
import {
  createDemoWalletClient,
  fetchDemoManifest,
  getDemoExplorerBaseUrl,
  getDemoManifest,
  getDemoRpcBaseUrl,
  getRuntimeEnvironment,
  requestDemoFunds,
  setDemoManifest,
  type AppEnvironmentMode,
  type DemoManifest,
  type FundSandboxResponse,
} from '../lib/environment'

const DEMO_PK_SESSION_KEY = 'moonglade-demo-pk:v1'
const DEMO_WALLET_ACTIVE_KEY = 'moonglade-demo-wallet-active:v1'

function loadStoredDemoKey(): Hex | null {
  if (typeof window === 'undefined') return null
  try {
    const active = window.sessionStorage.getItem(DEMO_WALLET_ACTIVE_KEY) === 'true'
    const pk = window.sessionStorage.getItem(DEMO_PK_SESSION_KEY)
    if (active && pk && isHex(pk) && pk.length === 66) {
      return pk
    }
  } catch {
    // Ignore sessionStorage errors.
  }
  return null
}

function saveDemoKey(pk: Hex | null): void {
  if (typeof window === 'undefined') return
  try {
    if (pk) {
      window.sessionStorage.setItem(DEMO_PK_SESSION_KEY, pk)
      window.sessionStorage.setItem(DEMO_WALLET_ACTIVE_KEY, 'true')
    } else {
      window.sessionStorage.removeItem(DEMO_PK_SESSION_KEY)
      window.sessionStorage.setItem(DEMO_WALLET_ACTIVE_KEY, 'false')
    }
  } catch {
    // Ignore sessionStorage errors.
  }
}

export interface EnvironmentContextValue {
  mode: AppEnvironmentMode
  isDemo: boolean
  rpcUrl: string
  explorerUrl: string
  manifest: DemoManifest | null
  manifestLoading: boolean
  demoAccountAddress: Address | undefined
  demoWalletClient: WalletClient | undefined
  funding: boolean
  clearFundingStatus: () => void
  fundError: string | null
  fundResult: FundSandboxResponse | null
  widgetOpen: boolean
  setWidgetOpen: (open: boolean) => void
  disableDemoWallet: () => void
  resetDemoWallet: () => void
  fundWallet: (tokenAddress: Address, amount: string) => Promise<FundSandboxResponse | null>
  refreshManifest: () => Promise<void>
}

const EnvironmentContext = createContext<EnvironmentContextValue | null>(null)

export function EnvironmentProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()

  const [mode] = useState<AppEnvironmentMode>(() => getRuntimeEnvironment().mode)
  const [manifest, setManifestState] = useState<DemoManifest | null>(() => getDemoManifest())
  const [manifestLoading, setManifestLoading] = useState<boolean>(
    () => getRuntimeEnvironment().mode === 'demo' && getDemoManifest() === null,
  )
  const [manifestEpoch, setManifestEpoch] = useState(0)

  const [demoPrivateKey, setDemoPrivateKey] = useState<Hex | null>(() => loadStoredDemoKey())

  const [widgetOpen, setWidgetOpen] = useState(false)
  const [funding, setFunding] = useState(false)
  const [fundError, setFundError] = useState<string | null>(null)
  const [fundResult, setFundResult] = useState<FundSandboxResponse | null>(null)

  const demoWalletPair = useMemo(() => {
    if (mode !== 'demo' || !demoPrivateKey) return null
    return createDemoWalletClient(demoPrivateKey)
  }, [mode, demoPrivateKey])

  useEffect(() => {
    if (mode !== 'demo') return
    const controller = new AbortController()
    fetchDemoManifest(AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]))
      .then((loaded) => {
        if (controller.signal.aborted) return
        setManifestLoading(false)
        if (JSON.stringify(loaded) === JSON.stringify(getDemoManifest())) return
        setDemoManifest(loaded)
        setManifestState(loaded)
        void queryClient.invalidateQueries()
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setManifestLoading(false)
      })
    return () => controller.abort()
  }, [mode, manifestEpoch, queryClient])

  // Keep an open session current without hiding the last successful result during a refresh.
  useEffect(() => {
    if (mode !== 'demo') return
    const refresh = () => setManifestEpoch(epoch => epoch + 1)
    const timer = window.setInterval(refresh, 120_000)
    if (widgetOpen) refresh()
    return () => window.clearInterval(timer)
  }, [mode, widgetOpen])

  const clearFundingStatus = useCallback(() => {
    setFundError(null)
    setFundResult(null)
  }, [])

  const resetDemoWallet = useCallback(() => {
    const key = generatePrivateKey()
    saveDemoKey(key)
    setDemoPrivateKey(key)
    clearFundingStatus()
    void queryClient.invalidateQueries()
    return createDemoWalletClient(key).address
  }, [clearFundingStatus, queryClient])

  const fundWallet = useCallback(
    async (tokenAddress: Address, amount: string): Promise<FundSandboxResponse | null> => {
      if (mode !== 'demo' || !manifest?.faucetTokens?.length || funding) return null
      const recipient = demoWalletPair?.address ?? resetDemoWallet()
      setFunding(true)
      clearFundingStatus()
      try {
        const res = await requestDemoFunds(recipient, tokenAddress, amount)
        setFundResult(res)
        void queryClient.invalidateQueries()
        return res
      } catch (err: unknown) {
        setFundError(err instanceof Error ? err.message : 'Demo faucet request failed.')
        return null
      } finally {
        setFunding(false)
      }
    },
    [mode, manifest, funding, clearFundingStatus, demoWalletPair?.address, resetDemoWallet, queryClient],
  )

  const disableDemoWallet = useCallback(() => {
    saveDemoKey(null)
    setDemoPrivateKey(null)
    clearFundingStatus()
    void queryClient.invalidateQueries()
  }, [clearFundingStatus, queryClient])

  const refreshManifest = useCallback(async () => {
    if (mode !== 'demo') return
    setManifestLoading(true)
    setManifestEpoch((n) => n + 1)
  }, [mode])

  const runtime = getRuntimeEnvironment()

  const value = useMemo<EnvironmentContextValue>(
    () => ({
      mode,
      isDemo: mode === 'demo',
      rpcUrl: mode === 'demo' ? getDemoRpcBaseUrl() : runtime.rpcUrl,
      explorerUrl: mode === 'demo' ? getDemoExplorerBaseUrl() : runtime.explorerUrl,
      manifest,
      manifestLoading,
      demoAccountAddress: demoWalletPair?.address,
      demoWalletClient: demoWalletPair?.wallet,
      funding,
      clearFundingStatus,
      fundError,
      fundResult,
      widgetOpen,
      setWidgetOpen,
      disableDemoWallet,
      resetDemoWallet,
      fundWallet,
      refreshManifest,
    }),
    [
      mode,
      runtime.rpcUrl,
      runtime.explorerUrl,
      manifest,
      manifestLoading,
      demoWalletPair,
      funding,
      clearFundingStatus,
      fundError,
      fundResult,
      widgetOpen,
      setWidgetOpen,
      disableDemoWallet,
      resetDemoWallet,
      fundWallet,
      refreshManifest,
    ],
  )

  return <EnvironmentContext.Provider value={value}>{children}</EnvironmentContext.Provider>
}

export function useEnvironment(): EnvironmentContextValue {
  const ctx = useContext(EnvironmentContext)
  if (!ctx) throw new Error('useEnvironment must be used within EnvironmentProvider.')
  return ctx
}
