import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generatePrivateKey } from 'viem/accounts'

async function openPage(hostname: string, search = '') {
  vi.resetModules()
  vi.stubGlobal('window', {
    location: { hostname, search },
    sessionStorage: { getItem: () => null, setItem: vi.fn() },
  })
  const env = await import('../environment')
  const contracts = await import('../contracts')
  return { env, contracts }
}

describe('one localhost app with two signing environments', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_LOCAL_DEMO_GATEWAY_PORT', '18787')
    vi.stubEnv('VITE_DEMO_RPC_URL', 'https://hosted-demo.example')
    vi.stubEnv('VITE_BASE_RPC_URL', 'https://base.example')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it.each(['localhost', '127.0.0.1', '[::1]'])('defaults %s to the local fork', async host => {
    const { env, contracts } = await openPage(host)
    const rpc = 'http://127.0.0.1:18787'
    expect(env.getRuntimeEnvironment()).toMatchObject({
      mode: 'demo', rpcUrl: rpc, manifestUrl: rpc + '/manifest', faucetUrl: rpc + '/fund', explorerUrl: '',
    })
    expect(contracts.CHAIN.id).toBe(31337)
    expect(contracts.supportsMarketChain(8453n)).toBe(true)
    expect(contracts.supportsMarketChain(31337n)).toBe(true)
    const { wallet } = env.createDemoWalletClient(generatePrivateKey())
    expect(wallet.chain?.id).toBe(31337)
    expect(contracts.explorerTxUrl('0x01')).toBe('')
    expect(contracts.LOCAL_FORK).toBe(true)
  })

  it('opens real Base on the same origin with no demo endpoints', async () => {
    const { env, contracts } = await openPage('localhost', '?env=mainnet')
    expect(env.getRuntimeEnvironment()).toMatchObject({
      mode: 'mainnet', rpcUrl: 'https://base.example', manifestUrl: null, faucetUrl: null,
    })
    expect(contracts.CHAIN.id).toBe(8453)
    expect(contracts.supportsMarketChain(31337n)).toBe(false)
    expect(contracts.explorerTxUrl('0x01')).toBe('https://basescan.org/tx/0x01')
  })

  it('keeps the hosted sandbox configured for a deployed frontend', async () => {
    const { env, contracts } = await openPage('moonglade.example', '?env=demo')
    expect(env.getRuntimeEnvironment().rpcUrl).toBe('https://hosted-demo.example')
    expect(contracts.CHAIN.id).toBe(8453)
    expect(contracts.LOCAL_FORK).toBe(false)
  })

  it('rejects a manifest for Base when the local sandbox expects 31337', async () => {
    const { env } = await openPage('localhost')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ chainId: 8453, deskA: { hook: '0x01' } })))
    await expect(env.fetchDemoManifest()).rejects.toThrow('different chain')
  })
})
