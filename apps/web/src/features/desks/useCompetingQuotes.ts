import { useQueries } from '@tanstack/react-query'
import type { Address } from 'viem'
import { routerAbi } from '../../lib/abis'
import { publicClient } from '../../lib/client'
import { CONTRACTS, type TradeMode } from '../../lib/contracts'
import { getRuntimeEnvironment } from '../../lib/environment'
import { buildTakerTraits } from '../../lib/traits'
import { parseAmount } from '../../lib/curve'
import { quoteDeskSwap } from './quoting'
import type { DeskQuote, DeskSnapshot } from './types'

interface Request {
  desks: DeskSnapshot[]
  selected: DeskSnapshot | undefined
  address?: Address
  mode: TradeMode
  amount: string
  slippageBps: number
  enabled: boolean
}

export function betterQuote(mode: TradeMode, candidate: DeskQuote, current: DeskQuote) {
  return mode === 'borrow' ? candidate.amountIn < current.amountIn : candidate.amountOut > current.amountOut
}

export function useCompetingQuotes({ desks, selected, address, mode, amount, slippageBps, enabled }: Request) {
  // Compare only interchangeable notes at the same block, with the same wallet and tolerance.
  const results = useQueries({
    queries: desks.map(desk => ({
      queryKey: [getRuntimeEnvironment().scopeKey, 'comparison', desk.hookAddress, desk.strategyHash,
        selected?.blockNumber.toString(), address, mode, amount, slippageBps],
      enabled: enabled && !!selected && !!amount.trim(),
      retry: false,
      staleTime: 10_000,
      queryFn: async () => {
        if (!selected) throw new Error('Market unavailable')
        const input = parseAmount(amount, mode === 'sell' ? desk.noteToken.decimals : desk.loanToken.decimals)
        const snapshot = { ...desk, user: selected.user, timestamp: selected.timestamp, blockNumber: selected.blockNumber }
        const quote = await quoteDeskSwap(snapshot, address ?? '0x000000000000000000000000000000000000dEaD', mode, input, slippageBps)
        if (!address) return { quote, ready: false }
        const exactIn = mode !== 'borrow'
        const traits = buildTakerTraits(exactIn, exactIn ? quote.minimumOutput : quote.maximumInput, quote.deadline)
        try {
          await publicClient.simulateContract({
            address: CONTRACTS.router, abi: routerAbi, functionName: 'swap',
            args: [desk.order, mode === 'lend' ? desk.loanToken.address : desk.noteAddress,
              mode === 'lend' ? desk.noteAddress : desk.loanToken.address, input, traits],
            account: address, blockNumber: selected.blockNumber,
          })
          return { quote, ready: true }
        } catch {
          return { quote, ready: false }
        }
      },
    })),
  })

  return desks.map((desk, i) => ({ desk, ...results[i].data, failed: results[i].isError }))
    .sort((a, b) => {
      if (!a.quote || !b.quote) return Number(!!b.quote) - Number(!!a.quote)
      if (a.ready !== b.ready) return a.ready ? -1 : 1
      return Number(betterQuote(mode, b.quote, a.quote)) - Number(betterQuote(mode, a.quote, b.quote))
    })
}
