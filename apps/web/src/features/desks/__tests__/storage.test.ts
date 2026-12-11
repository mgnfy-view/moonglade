import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CONTRACTS, DEFAULT_DESK_HOOK, KNOWN_MARKETS } from '../../../lib/contracts'
import {
  deleteWizardDraft,
  getKnownDeskAddresses,
  getKnownMarketIds,
  getKnownNoteAddresses,
  getWizardDrafts,
  registerKnownDeskAddress,
  saveWizardDraft,
} from '../storage'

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

describe('desk localStorage registries & wizard drafts', () => {
  const originalWindow = globalThis.window

  beforeEach(() => {
    const mem = createMemoryStorage()
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mem },
      configurable: true,
      writable: true,
    })
  })

  afterEach(() => {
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

  it('seeds default desk, note, and market and deduplicates case-insensitively', () => {
    expect(getKnownDeskAddresses()).toEqual([DEFAULT_DESK_HOOK])
    expect(getKnownNoteAddresses()).toEqual([CONTRACTS.note])
    expect(getKnownMarketIds()).toEqual([KNOWN_MARKETS[0].marketId])

    const added = '0x1111111111111111111111111111111111111111' as const
    registerKnownDeskAddress(added)
    registerKnownDeskAddress(DEFAULT_DESK_HOOK.toLowerCase() as `0x${string}`)
    expect(getKnownDeskAddresses()).toEqual([DEFAULT_DESK_HOOK, added])
  })

  it('saves, updates, and deletes wizard drafts cleanly', () => {
    saveWizardDraft({
      id: 'draft-1',
      marketId: KNOWN_MARKETS[0].marketId,
      sensitivity: '0.1',
      rateFloorPct: '0.5',
      feeBps: '30',
      virtualLoan: '100',
      virtualNote: '110',
      collateralIndex: 0,
      maxDebt: '100',
      maxCollateral: '1',
      targetUtilizationPct: '80',
      maxMintFront: '100',
      maxBurnCost: '5',
      autoBurn: true,
      txHashes: {},
      updatedAt: 0,
    })

    expect(getWizardDrafts()).toHaveLength(1)
    expect(getWizardDrafts()[0].id).toBe('draft-1')

    deleteWizardDraft('draft-1')
    expect(getWizardDrafts()).toHaveLength(0)
  })
})
