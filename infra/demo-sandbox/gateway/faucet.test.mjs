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
