import { Picker } from '../../../components/ui/Picker'
import { formatDateUtc, shortAddress } from '../../../lib/curve'
import type { TradeMode } from '../../../lib/contracts'
import type { DeskSnapshot, TokenMeta } from '../types'

function tokenChoices(tokens: TokenMeta[]) {
  const unique = [...new Map(tokens.map(t => [t.address, t])).values()]
  return unique.map(token => ({
    value: token.address, tokens: [token.address],
    label: unique.some(t => t !== token && t.symbol === token.symbol)
      ? `${token.symbol} · ${shortAddress(token.address)}` : token.symbol,
  }))
}

export function marketFields({ markets, current, mode, disabled, select }: {
  markets: DeskSnapshot[]
  current: DeskSnapshot
  mode: TradeMode
  disabled: boolean
  select: (desk: DeskSnapshot, collateralIndex?: number) => void
}) {
  const borrow = mode === 'borrow'
  const sameAsset = markets.filter(d => d.loanToken.address === current.loanToken.address)
  const collateral = current.collateralToken.address
  const choices = sameAsset.filter(d => !borrow || d.collateralOptions.some(c => c.token.address === collateral))
  const term = (desk: DeskSnapshot) => {
    const date = formatDateUtc(desk.desk.maturity)
    const names = desk.collateralOptions.map(c => c.token.symbol).join('/')
    return borrow ? date : `${date} · ${names}`
  }

  function choose(matches: DeskSnapshot[], token?: string) {
    const desk = matches.find(d => d.marketId === current.marketId)
      ?? matches.find(d => d.desk.maturity === current.desk.maturity) ?? matches[0]
    if (!desk) return
    select(desk, desk.collateralOptions.find(c => c.token.address === token)?.index)
  }

  const asset = (
    <Picker label="Loan asset" className="min-h-11 max-w-[50%] shrink-0 text-base"
      hint="Only markets with an open desk are available." disabled={disabled}
      value={current.loanToken.address} options={tokenChoices(markets.map(d => d.loanToken))}
      onChange={value => choose(markets.filter(d => d.loanToken.address === value))} />
  )
  const collateralField = borrow && (
    <Picker label="Collateral" className="min-h-11 max-w-[50%] shrink-0 text-base" disabled={disabled}
      value={collateral} options={tokenChoices(sameAsset.flatMap(d => d.collateralOptions.map(c => c.token)))}
      onChange={value => choose(sameAsset.filter(d => d.collateralOptions.some(c => c.token.address === value)), value)} />
  )
  const maturity = (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-ink-secondary">Maturity</span>
      <Picker className="min-h-11" label="Maturity" disabled={disabled} value={current.marketId}
        options={choices.map(d => ({
          value: d.marketId,
          label: term(d) + (choices.some(o => o !== d && term(o) === term(d)) ? ` · ${shortAddress(d.marketId)}` : ''),
        }))}
        onChange={value => choose(choices.filter(d => d.marketId === value), borrow ? collateral : undefined)} />
    </div>
  )
  return { asset, collateral: collateralField, maturity }
}
