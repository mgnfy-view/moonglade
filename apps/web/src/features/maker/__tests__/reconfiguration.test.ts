import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WalletClient } from 'viem'
import { executeReconfiguration } from '../executeReconfiguration'
import { CONTRACTS } from '../../../lib/contracts'
import { computeOrderHash } from '../../../lib/curve'
import {
  nextReconfigurationStep, readReconfiguration, reconfigurationKey, reconfigurationTerms, saveReconfiguration,
  type Reconfiguration,
} from '../reconfiguration'

const chain = vi.hoisted(() => ({
  sendContractTx: vi.fn(), waitForConfirmedTx: vi.fn(), loadDeskSnapshot: vi.fn(), simulateContract: vi.fn(),
}))
vi.mock('../../../lib/client', () => ({ publicClient: { simulateContract: chain.simulateContract } }))
vi.mock('../../../lib/desks', () => ({ loadDeskSnapshot: chain.loadDeskSnapshot }))
vi.mock('../../../lib/tx', () => ({
  sendContractTx: chain.sendContractTx, waitForConfirmedTx: chain.waitForConfirmedTx,
  TransactionReplacedError: class extends Error {}, TransactionRevertedError: class extends Error {},
}))

afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

function installStorage() {
  const records = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: {
      setItem: (key: string, value: string) => records.set(key, value),
      getItem: (key: string) => records.get(key) ?? null,
      removeItem: (key: string) => records.delete(key),
    },
    dispatchEvent: () => true,
  })
}

const inputs = {
  sensitivity: '0.1', rateFloorPct: '0.5', feeBps: '30', virtualLoan: '123', virtualNote: '150',
  collateralIndex: 0, maxDebt: '100', maxCollateral: '1', targetUtilizationPct: '80',
  maxMintFront: '12', maxBurnCost: '3', autoBurn: true,
}
const loanToken = { address: CONTRACTS.usdc, decimals: 6, symbol: 'USDC', name: 'USD Coin' }
const tokens = {
  loanToken, noteToken: loanToken,
  collateralOptions: [{ index: 0, token: loanToken, lltv: 0n, liquidationCursor: 0n, oracle: CONTRACTS.hook, oraclePrice: 0n }],
}
const terms = reconfigurationTerms(inputs, tokens)
const order = { maker: CONTRACTS.hook, traits: 0n, data: '0xab' as const }
const originalHash = computeOrderHash({ ...order, data: '0x12' })
const targetHash = computeOrderHash(order)
const txHash = `0x${'42'.repeat(32)}` as const
const draft: Reconfiguration = { originalHash, inputs, attempts: {} }
const live = {
  order, strategyHash: originalHash, curve: CONTRACTS.yieldSpace, curveData: terms.pricingData, riskConfig: terms.risk,
  desk: { active: true, registered: true }, budgets: { cashBudget: terms.vLoan, noteBudget: terms.vNote },
}

describe('desk reconfiguration recovery', () => {
  it('restarts at the remaining old-strategy operation after rejection or reload', () => {
    expect(nextReconfigurationStep(draft, live, terms)).toBe('deactivate')
    expect(nextReconfigurationStep(draft, { ...live, desk: { active: false, registered: true } }, terms)).toBe('dock')
    expect(nextReconfigurationStep(draft, { ...live, desk: { active: false, registered: false } }, terms)).toBe('configure')
  })

  it('ships the intended configured order after interruption and recognizes registration after a lost acknowledgement', () => {
    const saved = { ...draft, targetHash }
    const updated = { ...live, strategyHash: targetHash, desk: { active: true, registered: false } }
    expect(nextReconfigurationStep(saved, updated, terms)).toBe('ship')
    expect(nextReconfigurationStep(saved, { ...updated, desk: live.desk }, terms)).toBe('done')
  })

  it('rejects unrelated strategies, changed limits, different budgets, or a dock following a confirmed ship', () => {
    const updated = { ...live, strategyHash: targetHash }
    expect(() => nextReconfigurationStep(draft, updated, terms)).toThrow('strategy changed')
    const saved = { ...draft, targetHash }
    expect(() => nextReconfigurationStep(saved, { ...updated, riskConfig: { ...terms.risk, maxDebt: 1n } }, terms)).toThrow('configuration')
    expect(() => nextReconfigurationStep(saved, { ...updated, budgets: { cashBudget: 1n, noteBudget: terms.vNote } }, terms)).toThrow('different Aqua balances')
    const shipped: Reconfiguration = { ...saved, attempts: { ship: { hash: txHash, status: 'confirmed' } } }
    expect(nextReconfigurationStep(shipped, { ...updated, budgets: { cashBudget: 1n, noteBudget: 1n } }, terms)).toBe('done')
    expect(() => nextReconfigurationStep(shipped, { ...updated, desk: { active: true, registered: false } }, terms)).toThrow('since been docked')
  })

  it('restores public inputs, target hash and unresolved transaction only for the same maker and desk', () => {
    installStorage()
    const key = reconfigurationKey(CONTRACTS.hook, CONTRACTS.note)
    const saved: Reconfiguration = { ...draft, targetHash, attempts: { ship: { hash: txHash, status: 'pending' } } }
    saveReconfiguration(key, saved)
    expect(readReconfiguration(key)).toEqual(saved)
    expect(readReconfiguration(reconfigurationKey(CONTRACTS.hook, CONTRACTS.usdc))).toBeNull()
    expect(readReconfiguration(reconfigurationKey(CONTRACTS.note, CONTRACTS.note))).toBeNull()
    saveReconfiguration(key, null)
    expect(readReconfiguration(key)).toBeNull()
  })

  it('survives interruption after configure and after ship submission without sending either twice', async () => {
    installStorage()
    const maker = CONTRACTS.note
    const key = reconfigurationKey(CONTRACTS.hook, maker)
    const source = {
      ...live, ...tokens, hookAddress: CONTRACTS.hook, noteAddress: CONTRACTS.note, maker,
      desk: { active: false, registered: false },
    }
    let current = source
    const run = () => executeReconfiguration({
      wallet: {} as WalletClient, address: maker, snap: source, inputs, recoveryKey: key,
      setStatus: () => {}, setTxHash: () => {},
    })
    chain.loadDeskSnapshot.mockImplementation(async () => current)
    chain.simulateContract.mockResolvedValue({ result: targetHash })
    chain.sendContractTx.mockImplementationOnce(async ({ call, onSigning, onHash }) => {
      expect(call.functionName).toBe('configure')
      onSigning()
      expect(readReconfiguration(key)?.targetHash).toBe(targetHash)
      expect(readReconfiguration(key)?.signing).toBe('configure')
      onHash(txHash)
      current = { ...source, strategyHash: targetHash, desk: { active: true, registered: false } }
      return { transactionHash: txHash }
    }).mockImplementationOnce(async ({ call, onSigning }) => {
      expect(call.functionName).toBe('ship')
      onSigning()
      throw Object.assign(new Error('Wallet rejected'), { code: 4001 })
    })
    await expect(run()).rejects.toThrow('Wallet rejected')
    expect(readReconfiguration(key)?.attempts.configure).toEqual({ hash: txHash, status: 'confirmed' })

    const shipHash = `0x${'70'.repeat(32)}` as const
    chain.sendContractTx.mockImplementationOnce(async ({ call, onSigning, onHash }) => {
      expect(call.functionName).toBe('ship')
      expect(call.args[3]).toEqual([terms.vLoan, terms.vNote])
      onSigning()
      onHash(shipHash)
      throw new Error('RPC interrupted after broadcast')
    })
    await expect(run()).rejects.toThrow('RPC interrupted')
    expect(readReconfiguration(key)?.attempts.ship).toEqual({ hash: shipHash, status: 'pending' })

    chain.waitForConfirmedTx.mockRejectedValueOnce(new Error('still pending'))
    await expect(run()).rejects.toThrow('still pending')
    expect(chain.sendContractTx).toHaveBeenCalledTimes(3)

    current = { ...current, desk: { active: true, registered: true } }
    chain.waitForConfirmedTx.mockResolvedValueOnce({ transactionHash: shipHash })
    await expect(run()).resolves.toMatchObject({ hash: shipHash })
    expect(chain.sendContractTx).toHaveBeenCalledTimes(3)
    expect(readReconfiguration(key)).toBeNull()
  })
})
