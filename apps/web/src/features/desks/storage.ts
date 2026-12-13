import { isAddress, type Address, type Hex } from 'viem'
import { CONTRACTS } from '../../lib/contracts'
import {
  getActiveDefaultDeskHook,
  getActiveKnownMarkets,
  getDemoManifest,
  getRuntimeEnvironment,
} from '../../lib/environment'
import type { MakerWizardDraft } from './types'

const KNOWN_DESKS_PREFIX = 'moonglade-known-desks:v1'
const KNOWN_NOTES_PREFIX = 'moonglade-known-notes:v1'
const KNOWN_MARKETS_PREFIX = 'moonglade-known-markets:v1'
const WIZARD_DRAFTS_PREFIX = 'moonglade-maker-drafts:v1'

function scopedKey(prefix: string): string {
  return `${prefix}:${getRuntimeEnvironment().scopeKey}`
}

function readAddressList(key: string, seeds: readonly Address[]): Address[] {
  const seen = new Map<string, Address>()
  for (const addr of seeds) {
    if (isAddress(addr)) seen.set(addr.toLowerCase(), addr)
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(key)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && isAddress(item)) {
              seen.set(item.toLowerCase(), item)
            }
          }
        }
      }
    } catch {
      // Ignore storage read failures.
    }
  }
  return Array.from(seen.values())
}

function saveAddress(key: string, seeds: readonly Address[], address: Address): Address[] {
  const list = readAddressList(key, [...seeds, address])
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(key, JSON.stringify(list))
    } catch {
      // Ignore storage write failures.
    }
  }
  return list
}

function deskSeeds(): Address[] {
  if (getRuntimeEnvironment().mode === 'demo') {
    const manifest = getDemoManifest()
    return manifest?.deskA?.hook ? [manifest.deskA.hook, ...(manifest.offers ?? []).map(d => d.hook)] : []
  }
  const hook = getActiveDefaultDeskHook()
  return hook ? [hook] : []
}

function noteSeeds(): Address[] {
  if (getRuntimeEnvironment().mode === 'demo') {
    const manifest = getDemoManifest()
    if (!manifest) return []
    return [manifest.deskA.note, manifest.noteB.note, ...(manifest.offers ?? []).map(offer => offer.note)].filter((addr): addr is Address =>
      Boolean(addr && isAddress(addr)),
    )
  }
  return [CONTRACTS.note]
}

export function getKnownDeskAddresses(): Address[] {
  return readAddressList(scopedKey(KNOWN_DESKS_PREFIX), deskSeeds())
}

export function registerKnownDeskAddress(hookAddress: Address): Address[] {
  return saveAddress(scopedKey(KNOWN_DESKS_PREFIX), deskSeeds(), hookAddress)
}

export function getKnownNoteAddresses(): Address[] {
  return readAddressList(scopedKey(KNOWN_NOTES_PREFIX), noteSeeds())
}

export function registerKnownNoteAddress(noteAddress: Address): Address[] {
  return saveAddress(scopedKey(KNOWN_NOTES_PREFIX), noteSeeds(), noteAddress)
}

export function getKnownMarketIds(): Hex[] {
  const seen = new Map<string, Hex>()
  for (const item of getActiveKnownMarkets()) {
    seen.set(item.marketId.toLowerCase(), item.marketId)
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(scopedKey(KNOWN_MARKETS_PREFIX))
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && /^0x[0-9a-fA-F]{64}$/.test(item)) {
              seen.set(item.toLowerCase(), item as Hex)
            }
          }
        }
      }
    } catch {
      // Ignore storage errors.
    }
  }
  return Array.from(seen.values())
}

export function registerKnownMarketId(marketId: Hex): Hex[] {
  const list = Array.from(new Set([...getKnownMarketIds(), marketId]))
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(scopedKey(KNOWN_MARKETS_PREFIX), JSON.stringify(list))
    } catch {
      // Ignore storage errors.
    }
  }
  return list
}

export function getWizardDrafts(): MakerWizardDraft[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(scopedKey(WIZARD_DRAFTS_PREFIX))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as MakerWizardDraft[]) : []
  } catch {
    return []
  }
}

export function saveWizardDraft(draft: MakerWizardDraft): void {
  if (typeof window === 'undefined') return
  try {
    const existing = getWizardDrafts().filter((item) => item.id !== draft.id)
    const next = [{ ...draft, updatedAt: Date.now() }, ...existing].slice(0, 12)
    window.localStorage.setItem(scopedKey(WIZARD_DRAFTS_PREFIX), JSON.stringify(next))
  } catch {
    // Ignore storage errors.
  }
}

export function deleteWizardDraft(draftId: string): void {
  if (typeof window === 'undefined') return
  try {
    const next = getWizardDrafts().filter((item) => item.id !== draftId)
    window.localStorage.setItem(scopedKey(WIZARD_DRAFTS_PREFIX), JSON.stringify(next))
  } catch {
    // Ignore storage errors.
  }
}
