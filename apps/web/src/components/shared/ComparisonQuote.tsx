import { useQuery } from '@tanstack/react-query'
import { useActiveWallet } from '../../hooks/useActiveWallet'
import { routerAbi } from '../../lib/abis'
import { publicClient } from '../../lib/client'
import { CHAIN, CONTRACTS, DEFAULT_SLIPPAGE_BPS, type TradeMode } from '../../lib/contracts'
import { formatTokenAmount, parseAmount } from '../../lib/curve'
import { executionApr, quoteDeskSwap, type DeskSnapshot } from '../../lib/desks'
import { buildTakerTraits } from '../../lib/traits'
import { useEnvironment } from '../../theme/EnvironmentProvider'

export function ComparisonQuote({ desk, mode, amount }: { desk: DeskSnapshot; mode: TradeMode; amount: string }) {
  const { address } = useActiveWallet()
  const { mode: envMode } = useEnvironment()
  const query = useQuery({
    queryKey: ['comparison', envMode, CHAIN.id, desk.hookAddress, desk.strategyHash, desk.blockNumber.toString(), address, mode, amount],
    enabled: desk.desk.open && !!amount,
    retry: false,
    queryFn: async () => {
      const amountSpecified = parseAmount(amount, mode === 'sell' ? desk.noteToken.decimals : desk.loanToken.decimals)
      const quote = await quoteDeskSwap(desk, address ?? '0x000000000000000000000000000000000000dEaD', mode, amountSpecified, DEFAULT_SLIPPAGE_BPS)
      if (!address) return { quote, readiness: 'Connect to check wallet readiness.' }
      const exactIn = mode !== 'borrow'
      const traits = buildTakerTraits(exactIn, exactIn ? quote.minimumOutput : quote.maximumInput, quote.deadline)
      try {
        await publicClient.simulateContract({
          address: CONTRACTS.router,
          abi: routerAbi,
          functionName: 'swap',
          args: [
            desk.order,
            mode === 'lend' ? desk.loanToken.address : desk.noteAddress,
            mode === 'lend' ? desk.noteAddress : desk.loanToken.address,
            amountSpecified,
            traits,
          ],
          account: address,
          blockNumber: desk.blockNumber,
        })
        return { quote, readiness: 'Executable with current wallet permissions.' }
      } catch {
        return { quote, readiness: 'Cannot execute with current balances and permissions. Review setup on the desk.' }
      }
    },
  })
  if (!desk.desk.open || !amount) return null
  if (!query.data) return <p role="status">{query.isError ? 'Quote unavailable for this amount or wallet.' : 'Quoting…'}</p>
  const { quote, readiness } = query.data
  const quoted = mode === 'borrow' ? quote.amountIn : quote.amountOut
  const token = mode === 'sell' ? desk.loanToken : desk.noteToken
  return <div className="my-3 space-y-1 text-sm">
    <p>{mode === 'borrow' ? 'Notes required' : 'You receive'} · {formatTokenAmount(quoted, token.decimals, 6)} {token.symbol}</p>
    <p>Implied execution APR · {executionApr(desk, quote, mode)}</p>
    <p className="text-xs text-ink-muted">{readiness}</p>
  </div>
}
