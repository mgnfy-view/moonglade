import { erc20Abi, maxUint256, parseAbi, parseUnits, zeroAddress } from 'viem'

// Base market used by the local cbBTC desk, also available when the index is offline.
export const bitcoinMarketId = '0x9593c3a6dba45b6106af8dc8b45ba8c505d90d3d68a3d33f7c278dd921b637da'
const noteRegistry = parseAbi(['function isMoongladeNote(address) view returns (bool)'])

// Index data only prioritizes candidate IDs. Token addresses come from Midnight.
async function candidates(timestamp) {
  const ids = new Set([bitcoinMarketId])
  const seen = new Set()
  const url = new URL('https://api.morpho.org/v0/midnight/markets?chain_id=8453&limit=100')
  const signal = AbortSignal.timeout(15000)
  try {
    for (let page = 0; page < 10; page++) {
      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error('Index unavailable')
      const { data, cursor } = await response.json()
      for (const row of data) {
        if (row.chain_id !== 8453 || row.maturity <= Number(timestamp) + 86400 ||
            row.enter_gate !== zeroAddress || row.liquidator_gate !== zeroAddress ||
            !/^0x[0-9a-f]{64}$/i.test(row.market_id)) continue
        const pair = [row.loan_token, ...row.collaterals.map(c => c.token)].join(':').toLowerCase()
        if (seen.has(pair)) continue
        seen.add(pair)
        ids.add(row.market_id)
      }
      if (!cursor || cursor === url.searchParams.get('cursor')) break
      url.searchParams.set('cursor', cursor)
    }
  } catch {
    console.warn('[seed] Midnight index incomplete. Using available market IDs.')
  }
  return [...ids]
}

export function marketAssets(markets, midnight, timestamp, chainId) {
  const assets = new Map()
  for (const market of markets) {
    if (!market || ![8453n, BigInt(chainId)].includes(market.chainId) ||
        market.midnight.toLowerCase() !== midnight.toLowerCase() ||
        market.enterGate !== zeroAddress || market.liquidatorGate !== zeroAddress ||
        !market.collateralParams.length || market.maturity <= timestamp + 86400n) continue
    assets.set(market.loanToken, false)
    for (const { token } of market.collateralParams) {
      if (!assets.has(token)) assets.set(token, true)
    }
  }
  assets.delete(zeroAddress)
  return assets
}

export async function stockFaucet({ client, midnightAbi, manifest, source, transfer }) {
  const { contracts, faucetTreasury: treasury, deskA, chainId } = manifest
  const { timestamp } = await client.getBlock()
  const ids = [...new Set([deskA.marketId, ...(manifest.offers ?? []).map(o => o.marketId), ...await candidates(timestamp)])]
  const read = (address, functionName, args = []) => client.readContract({ address, abi: erc20Abi, functionName, args })
  const markets = []
  for (let i = 0; i < ids.length; i += 8) {
    const batch = await Promise.allSettled(ids.slice(i, i + 8).map(id =>
      client.readContract({ address: contracts.midnight, abi: midnightAbi, functionName: 'toMarket', args: [id] })))
    for (const result of batch) if (result.status === 'fulfilled') markets.push(result.value)
  }

  const inventory = []
  const assets = marketAssets(markets, contracts.midnight, timestamp, chainId)
  for (const [address, collateralOnly] of assets) {
    try {
      const [symbol, decimals, isNote, balance, available] = await Promise.all([
        read(address, 'symbol'), read(address, 'decimals'),
        client.readContract({ address: contracts.factory, abi: noteRegistry, functionName: 'isMoongladeNote', args: [address] }),
        read(address, 'balanceOf', [treasury]), read(address, 'balanceOf', [source]),
      ])
      if (isNote || /^mgnote/i.test(symbol) || !/^[A-Za-z0-9._+-]{1,24}$/.test(symbol) || decimals > 18) continue
      const unit = 10n ** BigInt(decimals)
      const batchSize = address.toLowerCase() === contracts.weth.toLowerCase() ? 5n * unit
        : decimals === 8 ? unit / 10n : 10000n * unit
      // Leave at least 75% of the source balance intact on this isolated fork.
      const target = batchSize * (decimals === 8 ? 200n : 20n)
      if (balance === 0n && available >= 4n) {
        const amount = available / 4n < target ? available / 4n : target
        await transfer(address, amount)
      }
      const stock = await read(address, 'balanceOf', [treasury])
      if (!stock) continue
      const check = await client.simulateContract({
        address, abi: erc20Abi, functionName: 'transfer', args: [source, stock < unit ? stock : unit], account: treasury,
      })
      if (!check.result) continue
      inventory.push({ address, symbol, decimals, collateralOnly })
    } catch {
      console.warn('[seed] Skipping unavailable faucet token', address)
    }
  }
  if (!inventory.length) throw new Error('No fundable Midnight assets found on this fork.')
  console.log('[seed] Available faucet assets:', inventory.map(t => t.symbol).join(', '))
  return inventory
}

export function parseFunding(manifest, tokenAddress, amount) {
  const token = typeof tokenAddress === 'string' && manifest?.faucetTokens?.find(t => t.address.toLowerCase() === tokenAddress.toLowerCase())
  if (!token || typeof amount !== 'string' || amount.length > 79 ||
      !/^(?:\d+|\d*\.\d+)$/.test(amount) || (amount.split('.')[1]?.length ?? 0) > token.decimals) return null
  const units = parseUnits(amount, token.decimals)
  if (units <= 0n || units > maxUint256) return null
  return { token, units }
}
