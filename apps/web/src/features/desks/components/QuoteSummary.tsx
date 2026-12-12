import { TokenIcon } from '../../../components/shared/TokenIcon'
import { formatUnits } from 'viem'
import type { TradeMode } from '../../../lib/contracts'
import { formatTokenAmount } from '../../../lib/curve'
import type { DeskQuote, DeskSnapshot } from '../../../lib/desks'
import { estimatedClaim, executionApr } from '../quoting'

interface QuoteSummaryProps {
  desk: DeskSnapshot
  mode: TradeMode
  quote: DeskQuote
}

export function QuoteSummary({ desk, mode, quote }: QuoteSummaryProps) {
  const payout = mode === 'lend' ? estimatedClaim(desk, quote.amountOut) : quote.amountOut
  const { decimals, symbol } = desk.loanToken
  const digits = payout >= 10n ** BigInt(decimals) ? 2 : 6
  return (
    <dl className="flex flex-wrap justify-between gap-4 py-4 text-sm tabular-nums">
      <div className="min-w-0">
        <dt className="text-ink-secondary">{mode === 'lend' ? 'Estimated payout' : 'You receive'}</dt>
        <dd className="mt-1 break-words text-2xl font-medium tracking-tight sm:text-3xl">
          {formatTokenAmount(payout, decimals, digits)} <span className="inline-flex items-center gap-1 align-middle text-base tracking-normal [&_img]:size-5"><TokenIcon address={desk.loanToken.address} />{symbol}</span>
        </dd>
      </div>
      {mode !== 'sell' && (
        <div className="ml-auto text-right">
          <dt className="text-ink-secondary">Implied APR</dt>
          <dd className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">{executionApr(desk, quote, mode)}</dd>
        </div>
      )}
    </dl>
  )
}

export function QuoteAmounts({ desk, mode, quote }: QuoteSummaryProps) {
  const notes = mode === 'borrow' ? quote.amountIn : quote.amountOut
  const payout = mode === 'lend' ? estimatedClaim(desk, notes) : quote.amountOut
  return (
    <>
      <div className="flex flex-wrap justify-between gap-1">
        <dt>{mode === 'lend' ? 'Estimated payout' : 'You receive'}</dt>
        <dd className="break-all">{formatUnits(payout, desk.loanToken.decimals)} {desk.loanToken.symbol}</dd>
      </div>
      {mode !== 'sell' && (
        <div className="flex flex-wrap justify-between gap-1">
          <dt>{mode === 'borrow' ? 'Notes required' : 'Notes received'}</dt>
          <dd>{formatTokenAmount(notes, desk.noteToken.decimals, 6)} {desk.noteToken.symbol}</dd>
        </div>
      )}
    </>
  )
}
