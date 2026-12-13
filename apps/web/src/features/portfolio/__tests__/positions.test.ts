import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Address } from 'viem'
import { discoverAllDesks, getKnownNoteAddresses, loadNoteRedemptionState, type NotePositionState } from '../../../lib/desks'
import { discoveryStart } from '../../../lib/discovery'
import { queryKeys } from '../../../lib/queryKeys'
import { setRuntimeEnvironment } from '../../../lib/environment'
import { PortfolioPage } from '../../../pages/PortfolioPage'
import { loadPortfolioPositions, type PortfolioPositions } from '../positions'

const account = '0x1111111111111111111111111111111111111111'
const first = '0x2222222222222222222222222222222222222222'
const second = '0x3333333333333333333333333333333333333333'
const signal = new AbortController().signal
const history = {
  notes: [], events: [], warning: '', hash: '0x01' as const,
  low: discoveryStart, high: discoveryStart + 1, tip: discoveryStart + 1,
}
vi.mock('../../../lib/desks', () => ({
  discoverAllDesks: vi.fn(), getKnownNoteAddresses: vi.fn(), loadNoteRedemptionState: vi.fn(),
  registerKnownNoteAddress: vi.fn(),
}))
vi.mock('../../../hooks/useActiveWallet', () => ({
  useActiveWallet: () => ({ address: account, isConnected: true }),
}))
vi.mock('../../../theme/EnvironmentProvider', () => ({ useEnvironment: () => ({ isDemo: false }) }))
vi.mock('../../../components/shared/WalletSlot', () => ({ WalletSlot: () => null }))

function note(noteAddress: Address, balance: bigint) {
  return {
    noteAddress, blockNumber: 123n, marketId: '0x01', maturity: 1800000000,
    noteToken: { address: noteAddress, symbol: 'mgNOTE', decimals: 0 },
    loanToken: { address: first, symbol: 'USDC', decimals: 6 },
    user: { noteBalance: balance, estimatedRedeemAssets: 0n, debt: 0n, postedCollaterals: [] },
  } as unknown as NotePositionState
}

function page(client: QueryClient) {
  return renderToStaticMarkup(createElement(QueryClientProvider, { client },
    createElement(MemoryRouter, {}, createElement(PortfolioPage))))
}

function renderResult(result: PortfolioPositions) {
  const client = new QueryClient()
  client.setQueryData(queryKeys.portfolio.positions(account), result)
  return page(client)
}

describe('portfolio reads and balance display', () => {
  beforeEach(() => {
    vi.mocked(discoverAllDesks).mockResolvedValue({ desks: [], failed: [], history })
    vi.mocked(getKnownNoteAddresses).mockReturnValue([first, second])
  })
  afterEach(() => { vi.resetAllMocks(); setRuntimeEnvironment('mainnet') })

  it('finds newly created notes from chain history without storage or a live desk', async () => {
    vi.mocked(getKnownNoteAddresses).mockReturnValue([])
    vi.mocked(discoverAllDesks).mockResolvedValue({ desks: [], failed: [], history: { ...history, notes: [first] } })
    vi.mocked(loadNoteRedemptionState).mockResolvedValue(note(first, 5n))
    const result = await loadPortfolioPositions(account, undefined, signal)
    expect(result.notes.map(n => n.noteAddress)).toEqual([first])
  })

  it('only shows empty balances after complete discovery and successful reads', async () => {
    vi.mocked(loadNoteRedemptionState).mockImplementation(async address => note(address, 0n))
    const complete = await loadPortfolioPositions(account, undefined, signal)
    expect(complete.status).toBe('complete')
    expect(renderResult(complete)).toContain('no balances in the tracked notes')
    expect(renderResult(complete)).toContain('No debt or collateral in tracked markets')

    vi.mocked(discoverAllDesks).mockResolvedValue({ desks: [], failed: [], history: { ...history, low: discoveryStart + 1 } })
    const partial = await loadPortfolioPositions(account, complete, signal)
    const html = renderResult(partial)
    expect(html).toContain('Partial portfolio')
    expect(html).toContain('Retry')
    expect(html).not.toMatch(/no balances in the tracked notes|No debt or collateral in tracked markets|>0<\/p>/)
  })

  it('retains failed balances, updates successful balances, and recovers on retry', async () => {
    vi.mocked(loadNoteRedemptionState).mockImplementation(async addr => note(addr, 2n))
    const complete = await loadPortfolioPositions(account, undefined, signal)
    vi.mocked(discoverAllDesks).mockRejectedValue(new Error('Discovery offline'))
    vi.mocked(loadNoteRedemptionState).mockImplementation(async addr => {
      if (addr === first) throw new Error('Read failed')
      return note(addr, 5n)
    })
    const partial = await loadPortfolioPositions(account, complete, signal)
    expect(partial).toMatchObject({ status: 'partial', failedNotes: [first], discoveryIncomplete: true })
    expect(partial.notes.map(n => n.user.noteBalance)).toEqual([2n, 5n])
    expect(renderResult(partial)).toContain('Last verified at block 123')

    vi.mocked(loadNoteRedemptionState).mockRejectedValue(new Error('Read failed'))
    const stale = await loadPortfolioPositions(account, partial, signal)
    expect(stale.status).toBe('stale')
    expect(stale.notes).toEqual(partial.notes)
    expect(renderResult(stale)).toContain('Portfolio balances are stale')

    vi.mocked(discoverAllDesks).mockResolvedValue({ desks: [], failed: [], history })
    vi.mocked(loadNoteRedemptionState).mockImplementation(async addr => note(addr, 0n))
    const recovered = await loadPortfolioPositions(account, stale, signal)
    expect(recovered.status).toBe('complete')
    expect(renderResult(recovered)).toContain('no balances in the tracked notes')
  })

  it('marks a full outage unavailable and does not use balances from another account or environment', async () => {
    const client = new QueryClient()
    vi.mocked(loadNoteRedemptionState).mockImplementation(async addr => note(addr, 42n))
    client.setQueryData(queryKeys.portfolio.positions(second), await loadPortfolioPositions(second, undefined, signal))
    setRuntimeEnvironment('demo')
    client.setQueryData(queryKeys.portfolio.positions(account), await loadPortfolioPositions(account, undefined, signal))
    setRuntimeEnvironment('mainnet')
    vi.mocked(loadNoteRedemptionState).mockRejectedValue(new Error('Read failed'))
    const key = queryKeys.portfolio.positions(account)
    const result = await loadPortfolioPositions(account, client.getQueryData(key), signal)
    client.setQueryData(key, result)
    expect(result).toMatchObject({ status: 'unavailable', notes: [] })
    const html = page(client)
    expect(html).toContain('Portfolio unavailable')
    expect(html).not.toMatch(/42 mgNOTE|no balances in the tracked notes|No debt or collateral in tracked markets|>0<\/p>/)
  })
})
