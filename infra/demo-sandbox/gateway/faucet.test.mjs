import test from 'node:test'
import assert from 'node:assert/strict'
import { zeroAddress } from 'viem'
import { marketAssets, parseFunding } from './faucet.mjs'

const address = n => '0x' + String(n).padStart(40, '0')
const midnight = address(1)
const market = {
  chainId: 8453n, midnight, maturity: 100000n, enterGate: zeroAddress, liquidatorGate: zeroAddress,
  loanToken: address(2), collateralParams: [{ token: address(3) }, { token: address(4) }],
}

test('discovers additional assets and gives loan status priority over collateral', () => {
  const second = { ...market, chainId: 31337n, loanToken: address(3), collateralParams: [{ token: address(5) }] }
  assert.deepEqual([...marketAssets([market, second], midnight, 0n, 31337)], [
    [address(2), false], [address(3), false], [address(4), true], [address(5), true],
  ])
})

test('ignores foreign, gated, closed and empty markets', () => {
  const invalid = [{ chainId: 1n }, { midnight: address(9) }, { maturity: 86400n },
    { enterGate: address(9) }, { liquidatorGate: address(9) }, { collateralParams: [] }]
  assert.equal(marketAssets(invalid.map(v => ({ ...market, ...v })), midnight, 0n, 31337).size, 0)
})

test('funds only known addresses, respecting decimals even for duplicate symbols', () => {
  const manifest = { faucetTokens: [
    { address: address(2), symbol: 'TEST', decimals: 6 },
    { address: address(3), symbol: 'TEST', decimals: 8 },
  ] }
  assert.equal(parseFunding(manifest, address(3), '0.00000001').units, 1n)
  assert.equal(parseFunding(manifest, address(2), '10001').units, 10001000000n)
  for (const amount of ['0.00000001', '-1', '0', '9'.repeat(78), '1e2', 3]) {
    assert.equal(parseFunding(manifest, address(2), amount), null)
  }
  for (const key of [address(8), 'TEST', undefined]) assert.equal(parseFunding(manifest, key, '1'), null)
})

test('read-only refresh keeps separate maturities and excludes unfunded assets', async t => {
  const { stockFaucet } = await import('./faucet.mjs')
  const id = n => '0x' + String(n).padStart(64, '0')
  t.mock.method(globalThis, 'fetch', async () => Response.json({data: [1, 2].map(n => ({
    chain_id: 8453, market_id: id(n), maturity: 100000 + n,
    enter_gate: zeroAddress, liquidator_gate: zeroAddress,
  }))}))
  const client = {
    getBlock: async () => ({ timestamp: 0n }),
    readContract: async ({ address: token, functionName, args }) => {
      switch (functionName) {
        case 'toMarket': return { ...market, maturity: args[0] === id(1) ? 100001n : 100002n }
        case 'balanceOf': return token === market.loanToken ? 100n : 0n
        case 'symbol': return 'TOKEN'
        case 'decimals': return 6
        case 'isMoongladeNote': return false
        default: throw new Error(functionName)
      }
    },
    simulateContract: async () => ({ result: true }),
  }
  const result = await stockFaucet({ client, source: address(7), forkMarkets: [id(3)], manifest: {
    chainId: 8453, contracts: { midnight, weth: address(6) }, faucetTreasury: address(5),
    deskA: { marketId: id(1) },
  } })
  assert.ok([1, 2, 3].every(n => result.marketIds.includes(id(n))))
  assert.deepEqual(result.faucetTokens.map(token => token.address), [market.loanToken])
})
