import { zeroAddress, type Hex } from 'viem'
import { base } from 'viem/chains'
import { erc20Abi, midnightAbi } from '../../lib/abis'
import { publicClient } from '../../lib/client'
import { CHAIN, CONTRACTS, MATURITY_BUFFER_SECONDS } from '../../lib/contracts'
import { formatDateUtc, shortAddress } from '../../lib/curve'
import { scanDeskHistory } from '../../lib/discovery'
import { getDemoManifest, getRuntimeEnvironment } from '../../lib/environment'
import { marketRestriction } from '../desks/reads'
import { getKnownMarketIds } from '../desks/storage'

interface Candidate {
  chain_id: number
  market_id: string
  maturity: number
  enter_gate: string
  liquidator_gate: string
}

// The index supplies candidate IDs only. Never use its token addresses or risk parameters for execution.
async function addCandidates(ids: Set<Hex>, timestamp: number, signal: AbortSignal, start: string | null) {
  const url = new URL('https://api.morpho.org/v0/midnight/markets')
  url.searchParams.set('chain_id', String(CHAIN.id))
  url.searchParams.set('limit', '100')
  if (start) url.searchParams.set('cursor', start)
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(12_000)])
  const seen = new Set<string>()
  for (let page = 0; page < 4; page++) {
    const response = await fetch(url, { signal: timeout })
    if (!response.ok) throw new Error('Market directory unavailable.')
    const { data, cursor } = await response.json() as { data: Candidate[]; cursor?: string }
    for (const row of data) {
      if (row.chain_id === CHAIN.id && row.maturity > timestamp + MATURITY_BUFFER_SECONDS &&
          row.enter_gate === zeroAddress && row.liquidator_gate === zeroAddress &&
          /^0x[0-9a-f]{64}$/i.test(row.market_id)) {
        ids.add(row.market_id.toLowerCase() as Hex)
      }
    }
    if (!cursor) return null
    if (cursor === start || seen.has(cursor)) throw new Error('Market directory cursor repeated.')
    seen.add(cursor)
    url.searchParams.set('cursor', cursor)
  }
  return url.searchParams.get('cursor')
}

export async function discoverMarkets(signal: AbortSignal, start: string | null) {
  const block = await publicClient.getBlock()
  const ids = new Set(start ? [] : getKnownMarketIds().map(id => id.toLowerCase() as Hex))
  let complete = true
  let next: string | null = null
  const demo = getRuntimeEnvironment().mode === 'demo'
  const snapshot = demo ? getDemoManifest()?.marketIds : undefined
  if (!start) {
    for (const id of snapshot ?? []) ids.add(id.toLowerCase() as Hex)
    const history = await scanDeskHistory().catch(() => undefined)
    for (const id of history?.marketIds ?? []) ids.add(id.toLowerCase() as Hex)
    if (!history || history.warning) complete = false
  }
  // Hosted forks use Base's chain ID. Local forks only accept locally created markets.
  if (CHAIN.id === base.id && !snapshot?.length) {
    try {
      next = await addCandidates(ids, Number(block.timestamp), signal, start)
    } catch (error) {
      if (start || signal.aborted) throw error
      complete = false
    }
  }

  signal.throwIfAborted()
  const candidates = [...ids]
  // Both the Base deployment and its pinned fork have Multicall3 at this address.
  const at = {
    blockNumber: block.number,
    multicallAddress: base.contracts.multicall3.address,
    batchSize: 4096,
  }
  const checks = await publicClient.multicall({
    ...at,
    contracts: candidates.map(marketId => ({
      address: CONTRACTS.midnight, abi: midnightAbi, functionName: 'toMarket', args: [marketId],
    } as const)),
  })
  const eligible = checks.flatMap((check, i) => {
    if (check.status !== 'success') {
      // A newer Base market can legitimately be absent at the fork block.
      if (!demo) complete = false
      return []
    }
    const market = check.result
    if (marketRestriction(market, block.timestamp) || market.loanToken === zeroAddress) return []
    return [{
      marketId: candidates[i], maturity: Number(market.maturity),
      tokens: [market.loanToken, ...market.collateralParams.map(c => c.token)],
    }]
  })
  signal.throwIfAborted()
  const tokens = [...new Set(eligible.flatMap(m => m.tokens))]
  const metadata = await publicClient.multicall({
    ...at,
    contracts: tokens.map(address => ({ address, abi: erc20Abi, functionName: 'symbol' } as const)),
  })
  const symbols = new Map(tokens.map((token, i) => [token, metadata[i].result || shortAddress(token)]))
  const markets = eligible.map(({ marketId, maturity, tokens: [loan, ...collateral] }) => ({
    marketId, maturity, tokens: [loan, ...collateral],
    label: `${symbols.get(loan)} · ${collateral.map(t => symbols.get(t)).join(' / ')} · ${formatDateUtc(maturity)}`,
  }))
  markets.sort((a, b) => a.maturity - b.maturity || a.label.localeCompare(b.label))
  return { markets, complete, next }
}
