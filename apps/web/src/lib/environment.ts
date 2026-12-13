import {
  MethodNotSupportedRpcError,
  createWalletClient,
  http,
  type Address,
  type Hex,
  type Transport,
  type WalletClient,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base, foundry } from 'viem/chains'

export type AppEnvironmentMode = 'mainnet' | 'demo'

export interface DemoManifest {
  chainId: number
  seededAt: string
  faucetTreasury: Address
  forkBlock?: number
  marketIds?: Hex[]
  faucetTokens?: Array<{ symbol: string; address: Address; decimals: number; collateralOnly?: boolean }>
  deskA: {
    hook: Address
    note: Address
    marketId: Hex
    maker: Address
    maturity: string
    symbol: string
  }
  offers?: Array<{ hook: Address; marketId: Hex; note: Address; maturity: string; collateral: Address }>
  noteB: {
    note: Address
    marketId: Hex
    maturity: string
    symbol: string
    withdrawable: string
  }
  contracts: Record<string, Address>
}

export interface FundSandboxResponse {
  ok: boolean
  recipient: Address
  chainId: number
  symbol: string
  amount: string
  hash: Hex
  gasAdded: boolean
}

export interface RuntimeEnvironmentConfig {
  mode: AppEnvironmentMode
  scopeKey: string
  label: string
  rpcUrl: string
  explorerUrl: string
  manifestUrl: string | null
  faucetUrl: string | null
}

const ENV_SESSION_KEY = 'moonglade-env-mode:v1'
const MAINNET_EXPLORER_URL = 'https://basescan.org'
const DEFAULT_DEMO_RPC_URL = 'https://rpc.140-245-31-39.sslip.io'
const DEFAULT_DEMO_EXPLORER_URL = 'https://explorer.140-245-31-39.sslip.io'

const DEFAULT_MAINNET_DESK_HOOK = '0x4c448fB2E4966d653F5A70Bb1eDd58EF926Cac1b' as Address
const DEFAULT_MAINNET_MARKET_ID =
  '0x2231090fb0a9859a42ec77b8db118af2f725d06471390e326fbe5eeb9724af02' as Hex

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

export function getMainnetRpcUrl(): string {
  return import.meta.env.VITE_BASE_RPC_URL?.trim() || 'https://base-rpc.publicnode.com'
}

export function isLocalApp() {
  return typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
}

function getDemoChain() {
  if (!isLocalApp()) return base
  return {
    ...foundry,
    name: 'Local Base fork',
    rpcUrls: { default: { http: [getDemoRpcBaseUrl()] } },
  }
}

export function getActiveChain() {
  return currentMode === 'demo' ? getDemoChain() : base
}

export function getDemoRpcBaseUrl(): string {
  if (isLocalApp()) {
    return `${window.location.origin}/__demo`
  }
  return trimTrailingSlash(import.meta.env.VITE_DEMO_RPC_URL?.trim() || DEFAULT_DEMO_RPC_URL)
}

export function getDemoExplorerBaseUrl(): string {
  if (isLocalApp()) return ''
  return trimTrailingSlash(
    import.meta.env.VITE_DEMO_EXPLORER_URL?.trim() || DEFAULT_DEMO_EXPLORER_URL,
  )
}

function setStoredMode(mode: AppEnvironmentMode) {
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(ENV_SESSION_KEY, mode)
    } catch {
      // Ignore sessionStorage errors.
    }
  }
}

function resolveInitialMode(): AppEnvironmentMode {
  if (typeof window === 'undefined') return 'mainnet'
  try {
    const param = new URLSearchParams(window.location.search).get('env')
    if (param === 'demo' || param === 'mainnet') {
      setStoredMode(param)
      return param
    }
    const stored = window.sessionStorage.getItem(ENV_SESSION_KEY)
    if (stored === 'demo' || stored === 'mainnet') return stored
  } catch {
    // Ignore URL or sessionStorage read failures.
  }
  return isLocalApp() ? 'demo' : 'mainnet'
}

let currentMode: AppEnvironmentMode = resolveInitialMode()
let currentManifest: DemoManifest | null = null

export function getRuntimeEnvironment(): RuntimeEnvironmentConfig {
  if (currentMode === 'demo') {
    const demoBase = getDemoRpcBaseUrl()
    return {
      mode: 'demo',
      scopeKey: isLocalApp() ? `local-demo:${demoBase}:${currentManifest?.seededAt ?? 'loading'}` : 'demo',
      label: 'Demo Sandbox',
      rpcUrl: demoBase,
      explorerUrl: getDemoExplorerBaseUrl(),
      manifestUrl: `${demoBase}/manifest`,
      faucetUrl: `${demoBase}/fund`,
    }
  }
  return {
    mode: 'mainnet',
    scopeKey: 'mainnet',
    label: 'Base Mainnet',
    rpcUrl: getMainnetRpcUrl(),
    explorerUrl: MAINNET_EXPLORER_URL,
    manifestUrl: null,
    faucetUrl: null,
  }
}

export function setRuntimeEnvironment(mode: AppEnvironmentMode): RuntimeEnvironmentConfig {
  currentMode = mode
  setStoredMode(mode)
  return getRuntimeEnvironment()
}

export function getDemoManifest(): DemoManifest | null {
  return currentManifest
}

export function setDemoManifest(manifest: DemoManifest | null): void {
  currentManifest = manifest
}

export function getActiveExplorerBaseUrl(): string {
  return getRuntimeEnvironment().explorerUrl
}

export function getActiveDefaultDeskHook(): Address | undefined {
  if (currentMode === 'demo') {
    return currentManifest?.deskA?.hook
  }
  return DEFAULT_MAINNET_DESK_HOOK
}

export function getActiveKnownMarkets(): Array<{ marketId: Hex; label: string }> {
  if (currentMode === 'demo') {
    if (!currentManifest) return []
    const entries: Array<{ marketId: Hex; label: string }> = [
      {
        marketId: currentManifest.deskA.marketId,
        label: `Demo Active Market (${currentManifest.deskA.symbol})`,
      },
      ...(currentManifest.offers ?? []).map(offer => ({
        marketId: offer.marketId,
        label: `Demo market ${offer.marketId.slice(0, 8)}`,
      })),
    ]
    const seen = new Set<string>()
    return entries.filter((entry) => {
      const key = entry.marketId.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  return [
    {
      marketId: DEFAULT_MAINNET_MARKET_ID,
      label: 'Base · USDC / WETH',
    },
  ]
}

export async function fetchDemoManifest(signal?: AbortSignal): Promise<DemoManifest> {
  const url = `${getDemoRpcBaseUrl()}/manifest`
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  const data = (await res.json().catch(() => null)) as
    | (DemoManifest & { error?: string })
    | null
  if (!res.ok || !data || !data.deskA?.hook) {
    throw new Error(data?.error || 'Demo sandbox manifest is currently unavailable.')
  }
  if (data.chainId !== getDemoChain().id) {
    throw new Error('The demo manifest belongs to a different chain.')
  }
  return data
}

export async function ensureDemoGas(wallet: WalletClient, address: Address) {
  assertWalletEnvironment(wallet)
  if (currentMode !== 'demo') return
  const res = await fetch(`${getDemoRpcBaseUrl()}/fund`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, gasOnly: true }),
    signal: AbortSignal.timeout(30_000),
  })
  const result = await res.json().catch(() => null)
  if (!res.ok || !result?.ok || result.chainId !== getDemoChain().id || result.recipient !== address) {
    throw new Error('Could not add demo ETH for gas. Please retry.')
  }
}

export async function requestDemoFunds(address: Address, tokenAddress: Address, amount: string): Promise<FundSandboxResponse> {
  const res = await fetch(`${getDemoRpcBaseUrl()}/fund`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, tokenAddress, amount }),
  })
  const payload = (await res.json().catch(() => null)) as
    | (FundSandboxResponse & { error?: string })
    | null

  if (!res.ok || !payload?.ok) {
    throw new Error(payload?.error || 'Demo faucet request failed.')
  }

  return payload
}

const sandboxWallets = new WeakSet<WalletClient>()

export function assertWalletEnvironment(wallet: WalletClient) {
  if (sandboxWallets.has(wallet) !== (currentMode === 'demo')) {
    throw new Error('The wallet belongs to another environment. Reconnect in the selected mode.')
  }
}

export function createDemoWalletClient(privateKey: Hex): {
  address: Address
  wallet: WalletClient
} {
  const account = privateKeyToAccount(privateKey)
  const baseTransport = http(getDemoRpcBaseUrl(), {
    retryCount: 1,
    timeout: 20_000,
  })
  // Prevent viem from probing `eth_fillTransaction` (blocked on the public demo proxy) before signing locally.
  const transport: Transport = (params) => {
    const inner = baseTransport(params)
    return {
      ...inner,
      request: (async (args: { method: string; params?: unknown }) => {
        if (args.method === 'eth_fillTransaction') {
          throw new MethodNotSupportedRpcError(new Error('eth_fillTransaction disabled in demo sandbox'))
        }
        return inner.request(args as never)
      }) as typeof inner.request,
    }
  }
  const wallet = createWalletClient({
    account,
    chain: getDemoChain(),
    transport,
  })
  sandboxWallets.add(wallet)
  return { address: account.address, wallet }
}
