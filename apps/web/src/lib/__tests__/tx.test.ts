import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitForConfirmedTx, TransactionReplacedError, TransactionRevertedError } from '../tx'

const { wait } = vi.hoisted(() => ({ wait: vi.fn() }))
vi.mock('../client', () => ({ publicClient: { waitForTransactionReceipt: wait } }))

describe('transaction reconciliation', () => {
  afterEach(() => wait.mockReset())

  it('updates the saved hash when the same transaction is repriced', async () => {
    const receipt = { transactionHash: '0x02', status: 'success' }
    wait.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ reason: 'repriced', transactionReceipt: receipt })
      return receipt
    })
    const record = vi.fn()
    await expect(waitForConfirmedTx('0x01', 'Borrow', record)).resolves.toEqual(receipt)
    expect(record).toHaveBeenCalledWith('0x02')
  })

  it.each(['cancelled', 'replaced'])('rejects a confirmed %s request', async reason => {
    const receipt = { transactionHash: '0x02', status: 'success' }
    wait.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ reason, transactionReceipt: receipt })
      return receipt
    })
    await expect(waitForConfirmedTx('0x01', 'Borrow')).rejects.toBeInstanceOf(TransactionReplacedError)
  })

  it('distinguishes a mined revert from a receipt lookup failure', async () => {
    wait.mockResolvedValueOnce({ status: 'reverted' }).mockRejectedValueOnce(new Error('RPC offline'))
    await expect(waitForConfirmedTx('0x01', 'Borrow')).rejects.toBeInstanceOf(TransactionRevertedError)
    await expect(waitForConfirmedTx('0x01', 'Borrow')).rejects.toThrow('RPC offline')
  })
})
