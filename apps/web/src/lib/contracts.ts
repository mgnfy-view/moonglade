import type { Address, Hex } from 'viem'
import { base } from 'viem/chains'
import { getActiveExplorerBaseUrl } from './environment'

export const LOCAL_FORK = import.meta.env.DEV && import.meta.env.VITE_LOCAL_FORK === '1'
export const RPC_URL = LOCAL_FORK ? `http://127.0.0.1:${Number(import.meta.env.VITE_FORK_RPC_PORT || 8545)}` : import.meta.env.VITE_BASE_RPC_URL || 'https://base-rpc.publicnode.com'
export const CHAIN = LOCAL_FORK ? {
  ...base, id: 31337, name: 'Moonglade local fork',
  rpcUrls: { default: { http: [RPC_URL] } }, blockExplorers: undefined,
} : base
// The cloned market was initialized on Base before the fork.
export const MARKET_CHAIN_ID = base.id

export const CONTRACTS = {
  factory: '0xD44e3f86096F7e9B9ee143c688D9b77f2D884911',
  ratifier: '0x03F4b7cC154C52f19C4218efb55358Cf9B20A852',
  note: '0x1c98484DD2F116219fE919af98A7DC1568f1c7b1',
  yieldSpace: '0xE266e34d51b43684429B6081E8E522eD1D3fDafc',
  router: '0x0E55412F919a61B95070cE1D8afdA366910A4806',
  hook: '0x4c448fB2E4966d653F5A70Bb1eDd58EF926Cac1b',
  midnight: '0xAdedD8ab6dE832766Fedf0FaC4992E5C4D3EA18A',
  aqua: '0x1111113CCf1426A8E30e2bfF5E005d929bF6a90a',
  usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  weth: '0x4200000000000000000000000000000000000006',
} as const satisfies Record<string, Address>

export const DEFAULT_DESK_HOOK: Address = CONTRACTS.hook

export const MARKET_ID =
  '0x2231090fb0a9859a42ec77b8db118af2f725d06471390e326fbe5eeb9724af02' as const

export const KNOWN_MARKETS = [
  {
    marketId: MARKET_ID as Hex,
    label: 'USDC / WETH · 25 Dec 2026',
  },
] as const

export const ZERO_BYTES32 =
  '0x0000000000000000000000000000000000000000000000000000000000000000' as Hex

export const WAD = 10n ** 18n
export const ORACLE_PRICE_SCALE = 10n ** 36n
export const BPS = 10_000n
export const MAX_UINT128 = (1n << 128n) - 1n
export const MAX_UINT256 = (1n << 256n) - 1n
export const DEFAULT_SLIPPAGE_BPS = 50
export const DEADLINE_SECONDS = 20 * 60
export const MATURITY_BUFFER_SECONDS = 24 * 60 * 60
export const QUOTE_FRESHNESS_MS = 60_000

export type TradeMode = 'lend' | 'borrow' | 'sell'
export type DeskTab = TradeMode | 'redeem'

export function explorerAddressUrl(address: string): string {
  return `${getActiveExplorerBaseUrl()}/address/${address}`
}

export function explorerTxUrl(hash: string): string {
  return `${getActiveExplorerBaseUrl()}/tx/${hash}`
}
