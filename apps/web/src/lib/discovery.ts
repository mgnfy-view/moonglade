import { decodeAbiParameters, getAddress, isAddressEqual, keccak256, parseAbiParameters, parseAbiItem, slice, type Address, type Hex } from 'viem'
import { CHAIN, CONTRACTS, LOCAL_FORK } from './contracts'
import { publicClient } from './client'
import { getDemoManifest, getRuntimeEnvironment } from './environment'
import { midnightAbi } from './abis'
import { immutableOffsets, runtimeHash } from './artifacts/hookRuntime'

export const discoveryStart = LOCAL_FORK ? 54_118_783 : 54_081_085
export function historyStart() {
  const forkBlock = getRuntimeEnvironment().mode === 'demo' ? getDemoManifest()?.forkBlock : undefined
  return forkBlock === undefined ? discoveryStart : forkBlock + 1
}

const marketOutput = midnightAbi.find(item => item.type === 'function' && item.name === 'toMarket')!
const marketCreated = {
  type: 'event', name: 'MarketCreated',
  inputs: [
    { ...marketOutput.outputs[0], name: 'market', indexed: false },
    { type: 'bytes32', name: 'id', indexed: true },
  ],
} as const
const batch = 2000
function getStoreKey(scopeKey: string) {
  return `moonglade-history-v3:${scopeKey}:${historyStart()}:${CHAIN.id}:${CONTRACTS.router}`
}
const shipped = parseAbiItem('event Shipped(address maker,address app,bytes32 strategyHash,bytes strategy)')
const docked = parseAbiItem('event Docked(address maker,address app,bytes32 strategyHash)')
const created = parseAbiItem('event MoongladeNoteCreated(bytes32 indexed _marketId,address indexed _wrapper)')
const swap = parseAbiItem('event Swapped(bytes32 orderHash,address maker,address taker,address tokenIn,address tokenOut,uint256 amountIn,uint256 amountOut)')
const supportedTraits = [254,252,251,250,248,247,246].reduce((v, bit) => v | (1n << BigInt(bit)), 0n)
  | (0x003c003c00280014n << 160n)

export function hookFromStrategy(data: Hex, maker: Address, hash: Hex): Address | undefined {
  if (keccak256(data) !== hash) return
  try {
    const [order] = decodeAbiParameters(parseAbiParameters('(address maker,uint256 traits,bytes data)'), data)
    if (!isAddressEqual(maker, order.maker) || order.traits !== supportedTraits) return
    const hook = slice(order.data, 0, 20)
    if (slice(order.data, 20, 40) !== hook || slice(order.data, 40, 60) !== hook) return
    const program = slice(order.data, 60)
    const length = Number(slice(program, 1, 2))
    if (slice(program, 0, 1) !== '0xd0' || length < 40 || program.length !== 2 + (length + 12) * 2 ||
        slice(program, 2 + length, 4 + length) !== '0x1408') return
    return getAddress(hook)
  } catch { return }
}

export async function validateHookCode(address: Address, blockNumber: bigint) {
  const code = await publicClient.getCode({address, blockNumber})
  if (!code) throw new Error('No deployed desk implementation at this address.')
  const bytes = code.slice(2).split('')
  for (const offset of immutableOffsets) bytes.fill('0', offset * 2, (offset + 32) * 2)
  if (keccak256(`0x${bytes.join('')}`) !== runtimeHash) throw new Error('Unsupported desk hook implementation.')
}

interface Entry {
  kind: 'Shipped' | 'Docked' | 'Swapped'
  maker: Address
  strategy: Hex
  hook?: Address
  block: number
  index: number
  tx: Hex
}
interface Index {
  low: number
  high: number
  hash: Hex
  events: Entry[]
  notes: Address[]
  marketIds?: Hex[]
}
export type DeskHistory = Awaited<ReturnType<typeof scan>>
const memoryHistory = new Map<string, Index>()
const activeScans = new Map<string, Promise<DeskHistory>>()

async function readRange(from: number, to: number) {
  const range = {fromBlock: BigInt(from), toBlock: BigInt(to), strict: true} as const
  const [aqua, fills, notes, markets] = await Promise.all([
    publicClient.getLogs({...range, address: CONTRACTS.aqua, events: [shipped,docked]}),
    publicClient.getLogs({...range, address: CONTRACTS.router, event: swap}),
    publicClient.getLogs({...range, address: CONTRACTS.factory, event: created}),
    publicClient.getLogs({...range, address: CONTRACTS.midnight, event: marketCreated}),
  ])
  const events: Entry[] = []
  for (const log of aqua) {
    if (!isAddressEqual(log.args.app, CONTRACTS.router)) continue
    const hook = log.eventName === 'Shipped' ? hookFromStrategy(log.args.strategy,log.args.maker,log.args.strategyHash) : undefined
    if (log.eventName === 'Shipped' && !hook) continue
    events.push({kind: log.eventName, maker:log.args.maker, strategy:log.args.strategyHash, hook,
      block:Number(log.blockNumber),index:log.logIndex,tx:log.transactionHash})
  }
  for (const log of fills) events.push({kind:'Swapped', maker:log.args.maker,strategy:log.args.orderHash,
    block:Number(log.blockNumber),index:log.logIndex,tx:log.transactionHash})
  return {
    events, notes: notes.map(log => log.args._wrapper),
    marketIds: [...notes.map(log => log.args._marketId), ...markets.map(log => log.args.id)],
  }
}

async function scan(scopeKey: string) {
  const storeKey = getStoreKey(scopeKey)
  const head = await publicClient.getBlock()
  const tip = Number(head.number)
  let index: Index | undefined
  try {
    index = typeof window !== 'undefined' ? JSON.parse(window.localStorage.getItem(storeKey) || 'null') : undefined
  } catch { /* storage unavailable */ }
  index ??= memoryHistory.get(storeKey)
  if (index && (index.high > tip || (await publicClient.getBlock({blockNumber:BigInt(index.high)})).hash !== index.hash)) index = undefined
  let state: Index = index ?? {low:tip+1, high:tip, hash:head.hash, events:[], notes:[]}
  let warning = ''
  try {
    // Advance the tip first, then backfill older history a bounded page at a time.
    // Never jump the cursor over a failed RPC range.
    const ranges: [number,number][] = []
    if (index && tip > index.high) {
      const high = Math.min(tip, index.high + batch)
      ranges.push([index.high+1,high])
    }
    const start = historyStart()
    if (state.low > start) ranges.push([Math.max(start,state.low-batch),state.low-1])
    for (const [from,to] of ranges) {
      const end = await publicClient.getBlock({blockNumber:BigInt(to)})
      const page = await readRange(from,to)
      if ((await publicClient.getBlock({blockNumber:BigInt(to)})).hash !== end.hash) throw Error('Chain changed during scan')
      state = {low:Math.min(state.low,from), high:Math.max(state.high,to), hash:to>=state.high ? end.hash : state.hash,
        marketIds: [...new Set([...(state.marketIds ?? []), ...page.marketIds])],
        events:[...state.events,...page.events], notes:[...new Set([...state.notes,...page.notes])]}
      memoryHistory.set(storeKey, state)
      try {
        if (typeof window !== 'undefined') window.localStorage.setItem(storeKey, JSON.stringify(state))
      } catch { /* browser storage may be disabled */ }
    }
  } catch { warning = 'RPC history unavailable. Showing verified desks from the last successful scan.' }
  return {...state, tip, warning}
}

export function scanDeskHistory() {
  const scopeKey = getRuntimeEnvironment().scopeKey
  let activeScan = activeScans.get(scopeKey)
  if (!activeScan) {
    activeScan = scan(scopeKey).finally(() => {
      activeScans.delete(scopeKey)
    })
    activeScans.set(scopeKey, activeScan)
  }
  return activeScan
}
