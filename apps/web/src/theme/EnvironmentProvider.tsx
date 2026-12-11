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
  FaucetCooldownError,
  createDemoWalletClient,
  fetchDemoManifest,
  getDemoExplorerBaseUrl,
  getDemoManifest,
  getDemoRpcBaseUrl,
  getRuntimeEnvironment,
  requestDemoFunds,
  setDemoManifest,
  setRuntimeEnvironment,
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
  manifestError: string | null
  demoAccountAddress: Address | undefined
  demoWalletClient: WalletClient | undefined
  funding: boolean
  fundError: string | null
  fundResult: FundSandboxResponse | null
  cooldownSeconds: number
  switchMode: (nextMode: AppEnvironmentMode) => void
  enableDemoWallet: (autoFund?: boolean) => Promise<void>
  disableDemoWallet: () => void
  resetDemoWallet: () => Promise<void>
  fundWallet: (targetAddress?: Address) => Promise<FundSandboxResponse | null>
  refreshManifest: () => Promise<void>
}

const EnvironmentContext = createContext<EnvironmentContextValue | null>(null)

export function EnvironmentProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()

  const [mode, setMode] = useState<AppEnvironmentMode>(() => getRuntimeEnvironment().mode)
  const [manifest, setManifestState] = useState<DemoManifest | null>(() => getDemoManifest())
  const [manifestLoading, setManifestLoading] = useState<boolean>(
    () => getRuntimeEnvironment().mode === 'demo' && getDemoManifest() === null,
  )
  const [manifestError, setManifestError] = useState<string | null>(null)
  const [manifestEpoch, setManifestEpoch] = useState(0)

  const [demoPrivateKey, setDemoPrivateKey] = useState<Hex | null>(() => loadStoredDemoKey())

  const [funding, setFunding] = useState(false)
  const [fundError, setFundError] = useState<string | null>(null)
  const [fundResult, setFundResult] = useState<FundSandboxResponse | null>(null)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)

  const demoWalletPair = useMemo(() => {
    if (mode !== 'demo' || !demoPrivateKey) return null
    return createDemoWalletClient(demoPrivateKey)
  }, [mode, demoPrivateKey])

  useEffect(() => {
    if (mode !== 'demo') return
    const controller = new AbortController()
    fetchDemoManifest(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return
        setDemoManifest(loaded)
        setManifestState(loaded)
        setManifestError(null)
        setManifestLoading(false)
        void queryClient.invalidateQueries()
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setManifestError(err instanceof Error ? err.message : 'Unable to reach demo sandbox.')
        setManifestLoading(false)
      })
    return () => controller.abort()
  }, [mode, manifestEpoch, queryClient])

  useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldownSeconds])

  const fundWallet = useCallback(
    async (targetAddress?: Address): Promise<FundSandboxResponse | null> => {
      const recipient = targetAddress ?? demoWalletPair?.address
      if (!recipient) {
        setFundError('Activate the demo wallet or connect an EVM wallet first.')
        return null
      }
      setFunding(true)
      setFundError(null)
      try {
        const res = await requestDemoFunds(recipient)
        setFundResult(res)
        setCooldownSeconds(60)
        void queryClient.invalidateQueries()
        return res
      } catch (err: unknown) {
        if (err instanceof FaucetCooldownError) {
          setCooldownSeconds(err.retryAfterSeconds)
        }
        setFundError(err instanceof Error ? err.message : 'Demo faucet request failed.')
        return null
      } finally {
        setFunding(false)
      }
    },
    [demoWalletPair?.address, queryClient],
  )

  const switchMode = useCallback(
    (nextMode: AppEnvironmentMode) => {
      if (nextMode === mode) return
      setRuntimeEnvironment(nextMode)
      setMode(nextMode)
      setFundError(null)
      setFundResult(null)
      if (nextMode === 'demo') {
        setManifestLoading(true)
        setManifestError(null)
        setManifestEpoch((n) => n + 1)
      }
      queryClient.clear()
    },
    [mode, queryClient],
  )

  const enableDemoWallet = useCallback(
    async (autoFund = true) => {
      let pk = demoPrivateKey
      let createdFresh = false
      if (!pk) {
        pk = generatePrivateKey()
        createdFresh = true
      }
      saveDemoKey(pk)
      setDemoPrivateKey(pk)
      const { address } = createDemoWalletClient(pk)
      void queryClient.invalidateQueries()
      if (autoFund && createdFresh) {
        await fundWallet(address)
      }
    },
    [demoPrivateKey, fundWallet, queryClient],
  )

  const disableDemoWallet = useCallback(() => {
    saveDemoKey(null)
    setDemoPrivateKey(null)
    setFundError(null)
    setFundResult(null)
    void queryClient.invalidateQueries()
  }, [queryClient])

  const resetDemoWallet = useCallback(async () => {
    const freshPk = generatePrivateKey()
    saveDemoKey(freshPk)
    setDemoPrivateKey(freshPk)
    setFundError(null)
    setFundResult(null)
    setCooldownSeconds(0)
    const { address } = createDemoWalletClient(freshPk)
    void queryClient.invalidateQueries()
    await fundWallet(address)
  }, [fundWallet, queryClient])

  const refreshManifest = useCallback(async () => {
    if (mode !== 'demo') return
    setManifestLoading(true)
    setManifestError(null)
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
      manifestError,
      demoAccountAddress: demoWalletPair?.address,
      demoWalletClient: demoWalletPair?.wallet,
      funding,
      fundError,
      fundResult,
      cooldownSeconds,
      switchMode,
      enableDemoWallet,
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
      manifestError,
      demoWalletPair,
      funding,
      fundError,
      fundResult,
      cooldownSeconds,
      switchMode,
      enableDemoWallet,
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
