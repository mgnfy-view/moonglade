import { createPublicClient, http } from 'viem'
import { CHAIN } from './contracts'
import { getRuntimeEnvironment, type AppEnvironmentMode } from './environment'

function createScopedClient(rpcUrl: string) {
  return createPublicClient({
    chain: CHAIN,
    transport: http(rpcUrl, {
      batch: { wait: 20, batchSize: 8 },
      retryCount: 1,
      timeout: 15_000,
    }),
  })
}

export type MoongladePublicClient = ReturnType<typeof createScopedClient>

const clientCache = new Map<AppEnvironmentMode, { rpcUrl: string; client: MoongladePublicClient }>()

export function getPublicClient(): MoongladePublicClient {
  const env = getRuntimeEnvironment()
  const cached = clientCache.get(env.scopeKey)
  if (cached && cached.rpcUrl === env.rpcUrl) {
    return cached.client
  }
  const client = createScopedClient(env.rpcUrl)
  clientCache.set(env.scopeKey, { rpcUrl: env.rpcUrl, client })
  return client
}

export const publicClient: MoongladePublicClient = new Proxy({} as MoongladePublicClient, {
  get(_target, prop) {
    const active = getPublicClient()
    const value = Reflect.get(active, prop, active)
    return typeof value === 'function' ? value.bind(active) : value
  },
})
