import { useSyncExternalStore } from 'react'
import { isAddressEqual, type Address, type Hex } from 'viem'

export interface BorrowIntent {
  amount: string
  collateralAmount: string
  slippageBps: number
  strategyHash: Hex
  marketId: Hex
  collateralIndex: number
}

export interface BorrowStep {
  id: string
  to: Address
  data: Hex
  afterBlock: string
  hash?: Hex
}

export interface BorrowRecovery {
  intent: BorrowIntent
  confirmed: Record<string, Hex>
  pending?: BorrowStep
}

export function borrowRecoveryKey(environment: string, chainId: number, account: Address, desk: Address) {
  return ['moonglade-borrow-v1', environment, chainId, account.toLowerCase(), desk.toLowerCase()].join(':')
}

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener)
  window.addEventListener('moonglade-borrow-updated', listener)
  return () => {
    window.removeEventListener('storage', listener)
    window.removeEventListener('moonglade-borrow-updated', listener)
  }
}

export function useBorrowRecovery(key: string | null) {
  const stored = useSyncExternalStore(subscribe, () => {
    if (!key) return null
    try { return localStorage.getItem(key) }
    catch { return 'unavailable' }
  }, () => null)
  try {
    const recovery: BorrowRecovery | null = stored === null ? null : JSON.parse(stored)
    if (stored !== null && (!recovery?.intent || !recovery.confirmed)) throw new Error()
    return { recovery, storageError: null }
  } catch {
    return { recovery: null, storageError: 'Saved borrow progress is unavailable. Check browser storage before borrowing.' }
  }
}

export function readBorrowRecovery(key: string): BorrowRecovery | null {
  const raw = localStorage.getItem(key)
  return raw === null ? null : JSON.parse(raw)
}

export function writeBorrowRecovery(key: string, value: BorrowRecovery | null) {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, JSON.stringify(value))
  window.dispatchEvent(new Event('moonglade-borrow-updated'))
}

export async function withBorrowLock(key: string, fn: () => Promise<void>) {
  if (!navigator.locks) throw new Error('Borrow recovery requires a browser with Web Locks on a secure connection.')
  await navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error('This borrow is open in another tab. Finish the wallet request there.')
    await fn()
  })
}

export function confirmBorrowStep(record: BorrowRecovery, hash: Hex): BorrowRecovery {
  if (!record.pending) throw new Error('Missing pending borrow step.')
  return {
    intent: record.intent,
    confirmed: { ...record.confirmed, [record.pending.id]: hash },
  }
}

export function remainingBorrowCollateral(record: BorrowRecovery | null, collateral: bigint) {
  return record?.confirmed['supply-collateral'] ? 0n : collateral
}

interface RecoveryClient {
  getTransaction(args: { hash: Hex }): Promise<{
    from: Address
    to: Address | null
    input: Hex
    value: bigint
    nonce: number
  }>
  getTransactionReceipt(args: { hash: Hex }): Promise<{ status: 'success' | 'reverted'; blockNumber: bigint }>
}

export async function verifyBorrowReceipts(record: BorrowRecovery, client: Pick<RecoveryClient, 'getTransactionReceipt'>) {
  await Promise.all(Object.values(record.confirmed).map(async (hash) => {
    const receipt = await client.getTransactionReceipt({ hash })
    if (receipt.status !== 'success') throw new Error('A saved borrow confirmation changed. Review wallet activity.')
  }))
}

/** Called only after the user confirms they rejected the request in their wallet. */
export async function checkHashlessRejection(record: BorrowRecovery, account: Address, client: {
  getTransactionCount(args: { address: Address; blockNumber: bigint } | {
    address: Address; blockTag: 'latest' | 'pending'
  }): Promise<number>
}) {
  if (!record.pending || record.pending.hash) throw new Error('Check the submitted transaction receipt.')
  const [before, latest, pending] = await Promise.all([
    client.getTransactionCount({ address: account, blockNumber: BigInt(record.pending.afterBlock) }),
    client.getTransactionCount({ address: account, blockTag: 'latest' }),
    client.getTransactionCount({ address: account, blockTag: 'pending' }),
  ])
  if (before !== latest || latest !== pending) {
    throw new Error('The wallet sent a transaction or has one pending. Check wallet activity and enter the transaction hash.')
  }
}

/** Only a mined transaction matching this account and this exact wallet request can complete a step. */
export async function reconcileBorrow(
  record: BorrowRecovery, account: Address, client: RecoveryClient, walletHash?: Hex,
): Promise<BorrowRecovery> {
  const pending = record.pending
  if (!pending) return record
  const hash = walletHash ?? pending.hash
  if (!hash || !/^0x[0-9a-f]{64}$/i.test(hash)) {
    throw new Error('Check your wallet activity and enter the transaction hash to resolve this request.')
  }

  const [tx, receipt] = await Promise.all([
    client.getTransaction({ hash }), client.getTransactionReceipt({ hash }),
  ])
  if (!isAddressEqual(tx.from, account) || receipt.blockNumber <= BigInt(pending.afterBlock)) {
    throw new Error('This transaction does not match the pending wallet request.')
  }
  const matches = tx.to && isAddressEqual(tx.to, pending.to) && tx.input === pending.data && tx.value === 0n
  if (pending.hash && hash !== pending.hash) {
    const original = await client.getTransaction({ hash: pending.hash })
    if (tx.nonce !== original.nonce) throw new Error('Replacement transaction has a different nonce.')
    // A different mined call with this sender and nonce superseded the original request.
    if (!matches) return { intent: record.intent, confirmed: record.confirmed }
  }
  if (!matches) throw new Error('Transaction calldata does not match the pending borrow step.')
  if (receipt.status === 'reverted') return { intent: record.intent, confirmed: record.confirmed }
  return confirmBorrowStep(record, hash)
}

export function walletRejected(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  if ('code' in error && error.code === 4001) return true
  return 'cause' in error && error.cause !== error && walletRejected(error.cause)
}
