import type { Address } from 'viem'
import { CHAIN, type TradeMode } from './contracts'
import { getRuntimeEnvironment } from './environment'

function envScope() {
  return getRuntimeEnvironment().scopeKey
}

export const queryKeys = {
  desks: {
    all: () => [envScope(), 'desks', CHAIN.id] as const,
    detail: (hookAddress: Address, account?: Address) =>
      [envScope(), 'desks', CHAIN.id, 'detail', hookAddress.toLowerCase(), account?.toLowerCase() ?? 'anon'] as const,
    quote: (
      hookAddress: Address,
      strategyHash: string | undefined,
      account: Address,
      mode: TradeMode,
      amount: bigint,
      slippageBps: number,
      blockNumber: bigint | undefined,
    ) =>
      [
        envScope(),
        'desks',
        CHAIN.id,
        'quote',
        hookAddress.toLowerCase(),
        strategyHash ?? 'none',
        account.toLowerCase(),
        mode,
        amount.toString(),
        slippageBps,
        blockNumber?.toString() ?? 'latest',
      ] as const,
  },
  portfolio: {
    all: () => [envScope(), 'portfolio', CHAIN.id] as const,
    positions: (account?: Address) =>
      [envScope(), 'portfolio', CHAIN.id, 'positions', account?.toLowerCase() ?? 'anon'] as const,
  },
  notes: {
    all: () => [envScope(), 'notes', CHAIN.id] as const,
    redemption: (noteAddress: Address, account?: Address) =>
      [envScope(), 'notes', CHAIN.id, 'redemption', noteAddress.toLowerCase(), account?.toLowerCase() ?? 'anon'] as const,
    sim: (
      noteAddress: Address,
      account: Address | undefined,
      receiver: Address | undefined,
      shares: bigint,
      blockNumber: bigint | undefined,
    ) =>
      [
        envScope(),
        'notes',
        CHAIN.id,
        'sim',
        noteAddress.toLowerCase(),
        account?.toLowerCase() ?? 'anon',
        receiver?.toLowerCase() ?? 'none',
        shares.toString(),
        blockNumber?.toString() ?? 'latest',
      ] as const,
  },
  wizard: {
    market: (marketId: string | undefined) =>
      [envScope(), 'wizard', CHAIN.id, 'market', marketId?.toLowerCase() ?? 'none'] as const,
    hook: (hookAddress: Address | undefined, account?: Address) =>
      [envScope(), 'wizard', CHAIN.id, 'hook', hookAddress?.toLowerCase() ?? 'none', account?.toLowerCase() ?? 'anon'] as const,
    preview: (
      noteAddress: Address | undefined,
      curveData: string | undefined,
      vLoan: bigint | undefined,
      vNote: bigint | undefined,
      maturity: bigint | undefined,
      timestamp: bigint | undefined,
    ) =>
      [
        envScope(),
        'wizard',
        CHAIN.id,
        'preview',
        noteAddress?.toLowerCase() ?? 'none',
        curveData ?? 'none',
        vLoan?.toString() ?? '0',
        vNote?.toString() ?? '0',
        maturity?.toString() ?? '0',
        timestamp?.toString() ?? '0',
      ] as const,
  },
} as const
