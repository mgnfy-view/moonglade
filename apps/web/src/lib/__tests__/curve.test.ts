import { parseUnits } from 'viem'
import { describe, expect, it } from 'vitest'
import {
  computeOrderHash,
  decodeYieldSpaceParams,
  encodeSwapOrder,
  encodeYieldSpaceParams,
  formatCountdown,
  formatTokenAmount,
  parseAmount,
  shortAddress,
} from '../curve'

describe('curve helpers', () => {
  it('round-trips YieldSpace parameters', () => {
    const encoded = encodeYieldSpaceParams({
      sensitivity: parseUnits('0.1', 18),
      rateFloor: parseUnits('0.005', 18),
      feeBps: 30,
    })

    expect(encoded.length).toBe(38) // 0x + 18 bytes
    const decoded = decodeYieldSpaceParams(encoded)
    expect(decoded).toEqual({
      sensitivity: parseUnits('0.1', 18),
      rateFloor: parseUnits('0.005', 18),
      feeBps: 30,
    })
  })

  it('rejects invalid YieldSpace sensitivity or fee inputs', () => {
    expect(() =>
      encodeYieldSpaceParams({ sensitivity: 0n, rateFloor: 0n, feeBps: 30 }),
    ).toThrow(/Sensitivity/)

    expect(() =>
      encodeYieldSpaceParams({ sensitivity: 1n, rateFloor: 0n, feeBps: 10_000 }),
    ).toThrow(/Fee basis points/)

    expect(decodeYieldSpaceParams('0x1234')).toBeNull()
  })

  it('parses and formats token amounts accurately', () => {
    expect(parseAmount('', 6)).toBe(0n)
    expect(parseAmount('12.3456', 6)).toBe(12_345_600n)
    expect(() => parseAmount('1.1234567', 6)).toThrow(/at most 6 decimal/)
    expect(() => parseAmount('-5', 6)).toThrow()

    expect(formatTokenAmount(undefined, 6)).toBe('—')
    expect(formatTokenAmount(0n, 6)).toBe('0')
    expect(formatTokenAmount(1n, 18)).toBe('< 0.0001')
    expect(formatTokenAmount(1_250_500_000n, 6, 2)).toBe('1,250.5')
  })

  it('formats countdowns and short addresses cleanly', () => {
    expect(formatCountdown(1000, 1000)).toBe('0m')
    expect(formatCountdown(1000 + 30, 1000)).toBe('1m')
    expect(formatCountdown(1000 + 3 * 3600 + 15 * 60, 1000)).toBe('3h 15m')
    expect(formatCountdown(1000 + 2 * 86_400 + 5 * 3600, 1000)).toBe('2d 5h')

    expect(shortAddress('0x4c448fB2E4966d653F5A70Bb1eDd58EF926Cac1b')).toBe('0x4c44…ac1b')
    expect(shortAddress('0x1234')).toBe('0x1234')
  })

  it('produces deterministic SwapOrder encodings and keccak hashes', () => {
    const order = {
      maker: '0x51eb000000000000000000000000000000005282' as const,
      traits: 42n,
      data: '0xdeadbeef' as const,
    }
    const encoded = encodeSwapOrder(order)
    expect(encoded.startsWith('0x')).toBe(true)
    expect(computeOrderHash(order)).toBe(computeOrderHash(order))
  })
})
