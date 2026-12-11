import { BaseError, ContractFunctionRevertedError } from 'viem'
import { describe, expect, it } from 'vitest'
import { friendlyError } from '../errors'

describe('friendlyError', () => {
  it('maps known Solidity custom error names to readable messages', () => {
    const abiItem = {
      type: 'error',
      name: 'MoongladeNote__MarketNotMatured',
      inputs: [],
    } as const
    const reverted = new ContractFunctionRevertedError({
      abi: [abiItem],
      data: '0x',
      functionName: 'redeem',
    })
    reverted.data = { abiItem, errorName: 'MoongladeNote__MarketNotMatured', args: [] }

    const wrapped = new BaseError('outer', { cause: reverted })
    expect(friendlyError(wrapped)).toContain('Redemption opens at maturity')
  })

  it('handles unknown custom error names gracefully', () => {
    const abiItem = { type: 'error', name: 'YieldSpaceCurve__PriceAbovePar', inputs: [] } as const
    const reverted = new ContractFunctionRevertedError({
      abi: [abiItem],
      data: '0x',
      functionName: 'quote',
    })
    reverted.data = { abiItem, errorName: 'YieldSpaceCurve__PriceAbovePar', args: [] }

    const wrapped = new BaseError('outer', { cause: reverted })
    expect(friendlyError(wrapped)).toBe(
      'The contract rejected this action (YieldSpaceCurve__PriceAbovePar). Refresh state and parameters.',
    )
  })

  it('maps user wallet cancellations and plain errors', () => {
    const rejected = new BaseError('User rejected the request.')
    expect(friendlyError(rejected)).toContain('Wallet request cancelled')

    expect(friendlyError(new Error('Custom validation failure'))).toBe(
      'Custom validation failure',
    )
    expect(friendlyError('opaque')).toBe('The request failed. Refresh and try again.')
  })
})
