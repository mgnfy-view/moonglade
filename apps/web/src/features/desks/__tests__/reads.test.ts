import { expect, it, vi } from 'vitest'
import { readTokenMeta } from '../reads'

const { readContract } = vi.hoisted(() => ({ readContract: vi.fn() }))
vi.mock('../../../lib/client', () => ({ publicClient: { readContract } }))

it('retries token metadata after a transient decimals read failure', async () => {
  const token = '0x1111111111111111111111111111111111111111'
  readContract.mockRejectedValue(new Error('RPC unavailable'))
  await expect(readTokenMeta(token)).rejects.toThrow('Token metadata unavailable')

  readContract.mockResolvedValueOnce(6).mockResolvedValueOnce('USDC').mockResolvedValueOnce('USD Coin')
  await expect(readTokenMeta(token)).resolves.toEqual({ address: token, decimals: 6, symbol: 'USDC', name: 'USD Coin' })
  await readTokenMeta(token)
  expect(readContract).toHaveBeenCalledTimes(6)
})
