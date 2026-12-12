import type { Address } from 'viem'
import { discoveryStart } from '../../lib/discovery'
import {
  discoverAllDesks,
  getKnownNoteAddresses,
  loadNoteRedemptionState,
  type DeskSnapshot,
  type NotePositionState,
} from '../../lib/desks'

export interface PortfolioPositions {
  desks: DeskSnapshot[]
  notes: NotePositionState[]
  failedNotes: Address[]
  discoveryIncomplete: boolean
  status: 'complete' | 'partial' | 'stale' | 'unavailable'
}

export async function loadPortfolioPositions(
  account: Address,
  previous: PortfolioPositions | undefined,
  signal: AbortSignal,
): Promise<PortfolioPositions> {
  const discovery = await discoverAllDesks().catch(() => undefined)
  signal.throwIfAborted()
  const desks = discovery?.desks ?? []
  const history = discovery?.history
  const discoveryIncomplete = !history || !!history.warning || history.low > discoveryStart ||
    history.high < history.tip || Boolean(discovery?.failed.length)

  // Include this scan's results directly, even when browser storage is unavailable.
  const addresses = new Set([
    ...getKnownNoteAddresses(),
    ...(history?.notes ?? []),
    ...desks.map(desk => desk.noteAddress),
    ...(previous?.notes ?? []).map(note => note.noteAddress),
    ...(previous?.failedNotes ?? []),
  ].map(address => address.toLowerCase() as Address))
  const noteAddresses = [...addresses]
  const results = await Promise.allSettled(
    noteAddresses.map(noteAddress => loadNoteRedemptionState(noteAddress, account)),
  )
  signal.throwIfAborted()
  const cached = new Map(previous?.notes.map(note => [note.noteAddress.toLowerCase(), note]))
  const notes: NotePositionState[] = []
  const failedNotes: Address[] = []
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      notes.push(result.value)
      return
    }
    const address = noteAddresses[index]
    failedNotes.push(address)
    const lastRead = cached.get(address)
    if (lastRead) notes.push(lastRead)
  })

  let status: PortfolioPositions['status'] = 'complete'
  if (discoveryIncomplete || failedNotes.length) {
    if (failedNotes.length < noteAddresses.length) status = 'partial'
    else status = notes.length ? 'stale' : 'unavailable'
  }
  return { desks, notes, failedNotes, discoveryIncomplete, status }
}
