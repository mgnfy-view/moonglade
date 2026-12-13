import { afterEach, expect, it, vi } from 'vitest'
import { zeroAddress, type Hex } from 'viem'
import { CONTRACTS } from '../../lib/contracts'
import { setDemoManifest, setRuntimeEnvironment, type DemoManifest } from '../../lib/environment'
import { discoverMarkets } from './marketDirectory'

const { multicall, history } = vi.hoisted(() => ({ multicall: vi.fn(), history: vi.fn() }))
vi.mock('../../lib/client', () => ({ publicClient: { getBlock: async () => ({ number: 10n, timestamp: 100n }), multicall } }))
vi.mock('../../lib/discovery', () => ({ scanDeskHistory: history }))
const id = (n: number) => ('0x' + n.toString(16).padStart(64, '0')) as Hex

afterEach(() => {
  setRuntimeEnvironment('mainnet')
  setDemoManifest(null)
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('combines seeded, indexed and newly created demo markets and verifies each maturity on the fork', async () => {
  setRuntimeEnvironment('demo')
  setDemoManifest({ deskA: { marketId: id(1) }, marketIds: [id(1), id(2), id(3)] } as DemoManifest)
  history.mockResolvedValue({ marketIds: [id(4)] })
  const market = { chainId: 8453n, midnight: CONTRACTS.midnight, loanToken: CONTRACTS.usdc,
    enterGate: zeroAddress, liquidatorGate: zeroAddress, collateralParams: [{ token: CONTRACTS.weth }] }
  multicall.mockResolvedValueOnce([200000n,300000n,100n,400000n].map(maturity =>
    ({ status: 'success', result: { ...market, maturity } })))
    .mockResolvedValueOnce([{ result: 'USDC' }, { result: 'WETH' }])
  const { markets } = await discoverMarkets(new AbortController().signal, null)
  expect(markets.map(m => m.marketId)).toEqual([id(1), id(2), id(4)])
})

it('queries Base for candidate IDs even when an older hosted demo has no directory', async () => {
  setRuntimeEnvironment('demo')
  history.mockResolvedValue({marketIds: []})
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: [{
    chain_id: 8453, market_id: id(9), maturity: 200000, enter_gate: zeroAddress, liquidator_gate: zeroAddress,
  }] }))
  vi.stubGlobal('fetch', fetch)
  multicall.mockResolvedValueOnce([{ status: 'failure' }]).mockResolvedValueOnce([])
  const result = await discoverMarkets(new AbortController().signal, null)
  expect(multicall.mock.calls[0][0].contracts[0].args).toEqual([id(9)])
  expect(result.markets).toEqual([])
})
