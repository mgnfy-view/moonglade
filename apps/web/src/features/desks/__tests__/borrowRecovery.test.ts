import { afterEach, describe, expect, it, vi } from 'vitest'
import { zeroAddress, type Address, type Hex } from 'viem'
import {
  borrowRecoveryKey, checkHashlessRejection, confirmBorrowStep, readBorrowRecovery, reconcileBorrow,
  remainingBorrowCollateral, verifyBorrowReceipts, walletRejected, withBorrowLock, writeBorrowRecovery, type BorrowRecovery,
} from '../borrowRecovery'

const desk: Address = '0x1111111111111111111111111111111111111111'
const hash = `0x${'11'.repeat(32)}` as Hex
const replacement = `0x${'22'.repeat(32)}` as Hex
const pending: BorrowRecovery = {
  intent: {
    amount: '50', collateralAmount: '1', slippageBps: 50, strategyHash: hash,
    marketId: replacement, collateralIndex: 0,
  },
  confirmed: {},
  pending: { id: 'supply-collateral', to: desk, data: '0x1234', afterBlock: '10', hash },
}
const tx = { from: zeroAddress as Address, to: desk, input: '0x1234' as Hex, value: 0n, nonce: 42 }

function rpc() {
  return {
    getTransaction: vi.fn(async () => tx),
    getTransactionReceipt: vi.fn(async (): Promise<{status: 'success' | 'reverted'; blockNumber: bigint}> =>
      ({ status: 'success', blockNumber: 11n })),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('borrow recovery', () => {
  it('restores the confirmed deposit after reload and applies zero additional collateral to the retry', async () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      setItem: (key: string, value: string) => storage.set(key, value),
      getItem: (key: string) => storage.get(key) ?? null,
      removeItem: (key: string) => storage.delete(key),
    })
    vi.stubGlobal('window', new EventTarget())
    const key = borrowRecoveryKey('demo', 8453, zeroAddress, desk)
    writeBorrowRecovery(key, pending)
    const restored = readBorrowRecovery(key)!
    const reconciled = await reconcileBorrow(restored, zeroAddress, rpc())
    writeBorrowRecovery(key, reconciled)
    expect(remainingBorrowCollateral(readBorrowRecovery(key), 10n ** 18n)).toBe(0n)
    expect(readBorrowRecovery(key)?.confirmed['supply-collateral']).toBe(hash)
    expect(readBorrowRecovery(key)?.intent.amount).toBe('50')
    for (const other of [
      borrowRecoveryKey('mainnet', 8453, zeroAddress, desk),
      borrowRecoveryKey('demo', 31337, zeroAddress, desk),
      borrowRecoveryKey('demo', 8453, desk, desk),
      borrowRecoveryKey('demo', 8453, zeroAddress, zeroAddress),
    ]) expect(readBorrowRecovery(other)).toBeNull()
  })

  it('requires a mined matching call before resolving an unknown wallet result', async () => {
    const record = { ...pending, pending: { ...pending.pending!, hash: undefined } }
    const client = rpc()
    await expect(reconcileBorrow(record, zeroAddress, client)).rejects.toThrow('wallet activity')
    client.getTransactionReceipt.mockRejectedValueOnce(new Error('receipt unavailable'))
    await expect(reconcileBorrow(record, zeroAddress, client, hash)).rejects.toThrow('receipt unavailable')
    client.getTransaction.mockResolvedValueOnce({ ...tx, input: '0x5678' })
    await expect(reconcileBorrow(record, zeroAddress, client, hash)).rejects.toThrow('calldata')
    client.getTransaction.mockResolvedValueOnce({ ...tx, from: desk })
    await expect(reconcileBorrow(record, zeroAddress, client, hash)).rejects.toThrow('match')
    client.getTransactionReceipt.mockResolvedValueOnce({ status: 'success', blockNumber: 9n })
    await expect(reconcileBorrow(record, zeroAddress, client, hash)).rejects.toThrow('match')
    expect((await reconcileBorrow(record, zeroAddress, client, hash)).confirmed['supply-collateral']).toBe(hash)
  })

  it('allows closing a rejected hashless request only with unchanged mined and pending nonces', async () => {
    const record = { ...pending, pending: { ...pending.pending!, hash: undefined } }
    const client = { getTransactionCount: vi.fn(async () => 42) }
    await expect(checkHashlessRejection(record, zeroAddress, client)).resolves.toBeUndefined()
    expect(client.getTransactionCount.mock.calls).toEqual([
      [{ address: zeroAddress, blockNumber: 10n }],
      [{ address: zeroAddress, blockTag: 'latest' }],
      [{ address: zeroAddress, blockTag: 'pending' }],
    ])
    client.getTransactionCount.mockResolvedValueOnce(42).mockResolvedValueOnce(42).mockResolvedValueOnce(43)
    await expect(checkHashlessRejection(record, zeroAddress, client)).rejects.toThrow('pending')
    client.getTransactionCount.mockResolvedValueOnce(41)
    await expect(checkHashlessRejection(record, zeroAddress, client)).rejects.toThrow('wallet activity')
    client.getTransactionCount.mockClear()
    await expect(checkHashlessRejection(pending, zeroAddress, client)).rejects.toThrow('receipt')
    expect(client.getTransactionCount).not.toHaveBeenCalled()
  })

  it('retains earlier confirmations when the pending swap reverted or was cancelled', async () => {
    const supplied = confirmBorrowStep(pending, hash)
    const swap = { ...supplied, pending: { ...pending.pending!, id: 'swap' } }
    const client = rpc()
    client.getTransactionReceipt.mockResolvedValueOnce({ status: 'reverted', blockNumber: 11n })
    expect(await reconcileBorrow(swap, zeroAddress, client)).toEqual(supplied)
    client.getTransaction.mockResolvedValueOnce({ ...tx, input: '0x' })
    expect(await reconcileBorrow(swap, zeroAddress, client, replacement)).toEqual(supplied)
    client.getTransaction.mockResolvedValueOnce({ ...tx, nonce: 41 })
    await expect(reconcileBorrow(swap, zeroAddress, client, replacement)).rejects.toThrow('different nonce')
    expect((await reconcileBorrow(swap, zeroAddress, client)).confirmed.swap).toBe(hash)
  })

  it('checks saved confirmations against the current chain before another borrow signature', async () => {
    const client = rpc()
    const supplied = confirmBorrowStep(pending, hash)
    client.getTransactionReceipt.mockRejectedValueOnce(new Error('missing receipt'))
    await expect(verifyBorrowReceipts(supplied, client)).rejects.toThrow('missing receipt')
    client.getTransactionReceipt.mockResolvedValueOnce({ status: 'reverted', blockNumber: 11n })
    await expect(verifyBorrowReceipts(supplied, client)).rejects.toThrow('confirmation changed')
    await expect(verifyBorrowReceipts(supplied, client)).resolves.toBeUndefined()
    expect(client.getTransactionReceipt).toHaveBeenCalledWith({ hash })
  })

  it('blocks a second tab from entering the same borrow and only recognizes explicit wallet rejections', async () => {
    vi.stubGlobal('navigator', { locks: { request: (_key: string, _opts: unknown, fn: (lock: null) => unknown) => fn(null) } })
    const send = vi.fn()
    await expect(withBorrowLock('same-desk', send)).rejects.toThrow('another tab')
    expect(send).not.toHaveBeenCalled()
    expect(walletRejected({ cause: { code: 4001 } })).toBe(true)
    expect(walletRejected(new Error('timeout'))).toBe(false)
  })
})
