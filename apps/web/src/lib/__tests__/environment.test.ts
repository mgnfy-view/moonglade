import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generatePrivateKey } from 'viem/accounts'
import type { Address, Hex, WalletClient } from 'viem'
import { CONTRACTS, DEFAULT_DESK_HOOK, explorerAddressUrl, explorerTxUrl } from '../contracts'
import {
  createDemoWalletClient,
  getActiveDefaultDeskHook,
  getActiveKnownMarkets,
  getDemoManifest,
  getRuntimeEnvironment,
  setDemoManifest,
  setRuntimeEnvironment,
  type DemoManifest,
} from '../environment'
import { assertConnectedWallet } from '../tx'
import { queryKeys } from '../queryKeys'
import {
  getKnownDeskAddresses,
  getKnownMarketIds,
  getKnownNoteAddresses,
  registerKnownDeskAddress,
} from '../../features/desks/storage'

function createMemoryStorage() {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
  }
}

const SAMPLE_MANIFEST: DemoManifest = {
  chainId: 8453,
  seededAt: '2026-12-10T00:00:00.000Z',
  faucetTreasury: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as Address,
  deskA: {
    hook: '0x3ba6735f94ccc260b3323c749e42e1cbb5e06425' as Address,
    note: '0x1c98484DD2F116219fE919af98A7DC1568f1c7b1' as Address,
    marketId: '0x2231090fb0a9859a42ec77b8db118af2f725d06471390e326fbe5eeb9724af02' as Hex,
    maker: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as Address,
    maturity: '1798210800',
    symbol: 'mgUSDC-A',
  },
  noteB: {
    note: '0xcaF15277860AeFe6221f15cdEFc8E9C27718dd0c' as Address,
    marketId: '0xd249a22ef17533729ca677cf5fd4d6b2286ec8983a91685bace732da39182031' as Hex,
    maturity: '1796927378',
    symbol: 'mgUSDC-B',
    withdrawable: '50000001000',
  },
  contracts: {},
}

describe('runtime environment switcher & demo sandbox isolation', () => {
  const originalWindow = globalThis.window

  beforeEach(() => {
    const localStorage = createMemoryStorage()
    const sessionStorage = createMemoryStorage()
    Object.defineProperty(globalThis, 'window', {
      value: {
        location: { search: '' },
        localStorage,
        sessionStorage,
      },
      configurable: true,
      writable: true,
    })
    setRuntimeEnvironment('mainnet')
    setDemoManifest(null)
  })

  afterEach(() => {
    setRuntimeEnvironment('mainnet')
    setDemoManifest(null)
    if (originalWindow === undefined) {
      Reflect.deleteProperty(globalThis, 'window')
    } else {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      })
    }
  })

  it('rejects cross-environment signers before contacting a wallet or RPC', async () => {
    const { wallet, address } = createDemoWalletClient(generatePrivateKey())
    await expect(assertConnectedWallet(wallet, address)).rejects.toThrow('another environment')
    setRuntimeEnvironment('demo')
    expect(getActiveDefaultDeskHook()).toBeUndefined()
    await expect(assertConnectedWallet({} as WalletClient, address)).rejects.toThrow('another environment')
  })

  it('defaults to Base Mainnet endpoints, Basescan explorer URLs, and mainnet query keys', () => {
    const env = getRuntimeEnvironment()
    expect(env.mode).toBe('mainnet')
    expect(env.explorerUrl).toBe('https://basescan.org')
    expect(explorerAddressUrl(DEFAULT_DESK_HOOK)).toBe(
      `https://basescan.org/address/${DEFAULT_DESK_HOOK}`,
    )
    expect(explorerTxUrl('0xabc')).toBe('https://basescan.org/tx/0xabc')
    expect(queryKeys.desks.all()[0]).toBe('mainnet')
  })

  it('switches to Demo Sandbox sslip.io RPC + Otterscan explorer and isolates storage & query keys', () => {
    const extraMainnetDesk = '0x9999999999999999999999999999999999999999' as Address
    registerKnownDeskAddress(extraMainnetDesk)

    const env = setRuntimeEnvironment('demo')
    expect(env.mode).toBe('demo')
    expect(env.rpcUrl).toBe('https://rpc.140-245-31-39.sslip.io')
    expect(env.explorerUrl).toBe('https://explorer.140-245-31-39.sslip.io')
    expect(explorerAddressUrl(SAMPLE_MANIFEST.deskA.hook)).toBe(
      `https://explorer.140-245-31-39.sslip.io/address/${SAMPLE_MANIFEST.deskA.hook}`,
    )
    expect(queryKeys.desks.all()[0]).toBe('demo')
    expect(window.sessionStorage.getItem('moonglade-env-mode:v1')).toBe('demo')

    setDemoManifest(SAMPLE_MANIFEST)
    expect(getDemoManifest()?.deskA.hook).toBe(SAMPLE_MANIFEST.deskA.hook)
    expect(getActiveDefaultDeskHook()).toBe(SAMPLE_MANIFEST.deskA.hook)
    expect(getActiveKnownMarkets().map((m) => m.marketId)).toEqual([
      SAMPLE_MANIFEST.deskA.marketId,
      SAMPLE_MANIFEST.noteB.marketId,
    ])
    expect(getKnownDeskAddresses()).toEqual([SAMPLE_MANIFEST.deskA.hook])
    expect(getKnownNoteAddresses()).toEqual([SAMPLE_MANIFEST.deskA.note, SAMPLE_MANIFEST.noteB.note])
    expect(getKnownMarketIds()).toEqual([
      SAMPLE_MANIFEST.deskA.marketId,
      SAMPLE_MANIFEST.noteB.marketId,
    ])

    // Switching back to mainnet restores mainnet desk registry cleanly
    setRuntimeEnvironment('mainnet')
    expect(getActiveDefaultDeskHook()).toBe(DEFAULT_DESK_HOOK)
    expect(getKnownDeskAddresses()).toContain(extraMainnetDesk)
    expect(getKnownNoteAddresses()).toEqual([CONTRACTS.note])
  })
})
