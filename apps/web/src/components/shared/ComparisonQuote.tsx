import { useQuery } from '@tanstack/react-query'
import { estimatedClaim } from '../../features/desks/quoting'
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
      if (!address) return { quote, readiness: 'Connect a wallet to check approvals.' }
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
        return { quote, readiness: 'Wallet simulation passed.' }
      } catch {
        return { quote, readiness: 'Simulation failed. Check balances, approvals and collateral.' }
      }
    },
  })
  if (!desk.desk.open || !amount) return null
  if (!query.data) return <p role="status">{query.isError ? 'Quote unavailable for this amount or wallet.' : 'Quoting…'}</p>
  const { quote, readiness } = query.data
  const cash = (value: bigint) => `${formatTokenAmount(value, desk.loanToken.decimals, 6)} ${desk.loanToken.symbol}`
  const notes = mode === 'borrow' ? quote.amountIn : quote.amountOut
  return (
    <div className="my-4 text-sm">
      <dl className="space-y-2 tabular-nums">
        <div className="flex flex-wrap justify-between gap-1 font-medium">
          <dt>{mode === 'lend' ? 'At maturity if fully repaid' : 'You receive'}</dt>
          <dd>{cash(mode === 'lend' ? estimatedClaim(desk, notes) : quote.amountOut)}</dd>
        </div>
        {mode !== 'sell' && (
          <div className="flex flex-wrap justify-between gap-1">
            <dt>{mode === 'borrow' ? 'Notes required' : 'Notes received'}</dt>
            <dd>{formatTokenAmount(notes, desk.noteToken.decimals, 6)} {desk.noteToken.symbol}</dd>
          </div>
        )}
        <div className="flex justify-between">
          <dt>Implied APR</dt>
          <dd>{executionApr(desk, quote, mode)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-ink-muted">{readiness}</p>
    </div>
  )
}
