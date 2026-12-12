import { useSyncExternalStore } from 'react'
import { BaseError, isAddressEqual, type Address, type Hex } from 'viem'
import { CHAIN, CONTRACTS, MAX_UINT128, WAD } from '../../lib/contracts'
import { computeOrderHash, encodeYieldSpaceParams, parseAmount } from '../../lib/curve'
import type { DeskSnapshot } from '../../lib/desks'
import { getRuntimeEnvironment } from '../../lib/environment'

export interface ReconfigureInputs {
  sensitivity: string
  rateFloorPct: string
  feeBps: string
  virtualLoan: string
  virtualNote: string
  collateralIndex: number
  maxDebt: string
  maxCollateral: string
  targetUtilizationPct: string
  maxMintFront: string
  maxBurnCost: string
  autoBurn: boolean
}

export const steps = {
  deactivate: 'Deactivate current strategy',
  dock: 'Dock old strategy on Aqua',
  configure: 'Configure updated curve & risk caps',
  ship: 'Ship updated strategy on Aqua',
} as const
export type Step = keyof typeof steps
export type Attempt = { hash: Hex; status: 'pending' | 'confirmed' | 'failed' }
export interface Reconfiguration {
  inputs: ReconfigureInputs
  originalHash: Hex
  targetHash?: Hex
  signing?: Step
  attempts: Partial<Record<Step, Attempt>>
}

export function reconfigurationKey(hook: Address, maker: Address) {
  return ['moonglade-reconfigure:v1', getRuntimeEnvironment().scopeKey, CHAIN.id, hook.toLowerCase(), maker.toLowerCase()].join(':')
}

export function saveReconfiguration(key: string, draft: Reconfiguration | null) {
  if (draft) window.localStorage.setItem(key, JSON.stringify(draft))
  else window.localStorage.removeItem(key)
  window.dispatchEvent(new Event('moonglade-reconfigure'))
}

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback)
  window.addEventListener('moonglade-reconfigure', callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener('moonglade-reconfigure', callback)
  }
}

export async function withReconfigurationLock(key: string, process: () => void | Promise<void>) {
  if (!navigator.locks) throw new Error('Open this desk on a secure connection in a browser that supports Web Locks.')
  await navigator.locks.request(key, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('This desk update is open in another tab.')
    await process()
  })
}

export function readReconfiguration(key: string): Reconfiguration | null {
  const raw = window.localStorage.getItem(key)
  return raw ? JSON.parse(raw) as Reconfiguration : null
}

export function useReconfiguration(key?: string): Reconfiguration | null {
  const raw = useSyncExternalStore(subscribe, () => {
    try { return key ? window.localStorage.getItem(key) : null } catch { return null }
  }, () => null)
  try { return raw ? JSON.parse(raw) as Reconfiguration : null } catch { return null }
}

export function walletRejectedRequest(error: unknown): boolean {
  const rejected = (cause: unknown) => typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 4001
  return rejected(error) || (error instanceof BaseError && !!error.walk(rejected))
}

export function reconfigurationTerms(inputs: ReconfigureInputs, desk: Pick<DeskSnapshot, 'loanToken' | 'noteToken' | 'collateralOptions'>) {
  const loanDec = desk.loanToken.decimals
  const collateral = desk.collateralOptions[inputs.collateralIndex]
  if (!collateral) throw new Error('Select a supported collateral.')
  const pricingData = encodeYieldSpaceParams({
    sensitivity: parseAmount(inputs.sensitivity, 18),
    rateFloor: parseAmount(inputs.rateFloorPct, 16),
    feeBps: Number(inputs.feeBps),
  })
  const vLoan = parseAmount(inputs.virtualLoan, loanDec)
  const vNote = parseAmount(inputs.virtualNote, desk.noteToken.decimals)
  if (vLoan <= 0n || vNote <= 0n) throw new Error('Virtual loan and note budgets must exceed zero.')
  const risk = {
    maxDebt: parseAmount(inputs.maxDebt, loanDec),
    maxMintFront: parseAmount(inputs.maxMintFront, loanDec),
    maxBurnCost: parseAmount(inputs.maxBurnCost, loanDec),
    collateralIndex: BigInt(inputs.collateralIndex),
    targetUtilization: parseAmount(inputs.targetUtilizationPct, 16),
    maxCollateral: parseAmount(inputs.maxCollateral, collateral.token.decimals),
    autoBurn: inputs.autoBurn,
  }
  if (risk.targetUtilization <= 0n || risk.targetUtilization >= WAD) {
    throw new Error('Target utilization must be strictly between 0% and 100%.')
  }
  if (risk.maxDebt > MAX_UINT128 || risk.maxCollateral > MAX_UINT128) {
    throw new Error('maxDebt and maxCollateral must fit inside uint128.')
  }
  return { pricingData, risk, vLoan, vNote }
}

type StrategyState = Pick<DeskSnapshot, 'strategyHash' | 'order' | 'riskConfig' | 'curve' | 'curveData'> & {
  desk: Pick<DeskSnapshot['desk'], 'active' | 'registered'>
  budgets: Pick<DeskSnapshot['budgets'], 'cashBudget' | 'noteBudget'>
}

export function nextReconfigurationStep(
  draft: Reconfiguration,
  desk: StrategyState,
  terms: ReturnType<typeof reconfigurationTerms>,
): Step | 'done' {
  if (draft.targetHash && desk.strategyHash === draft.targetHash) {
    const riskKeys = Object.keys(terms.risk) as (keyof typeof terms.risk)[]
    if (!desk.desk.active || !isAddressEqual(desk.curve, CONTRACTS.yieldSpace) ||
        desk.curveData !== terms.pricingData || computeOrderHash(desk.order) !== draft.targetHash ||
        riskKeys.some(key => desk.riskConfig[key] !== terms.risk[key])) {
      throw new Error('The saved strategy no longer matches the active hook configuration. Review the desk before continuing.')
    }
    if (!desk.desk.registered) {
      if (draft.attempts.ship?.status === 'confirmed') throw new Error('The updated strategy has since been docked.')
      return 'ship'
    }
    if (draft.attempts.ship?.status !== 'confirmed' && (desk.budgets.cashBudget !== terms.vLoan || desk.budgets.noteBudget !== terms.vNote)) {
      throw new Error('The strategy was registered with different Aqua balances. Review the desk before continuing.')
    }
    return 'done'
  }
  if (desk.strategyHash !== draft.originalHash || draft.attempts.configure?.status === 'confirmed') {
    throw new Error('The hook strategy changed since this update began. Review the desk before continuing.')
  }
  if (desk.desk.active) {
    if (draft.attempts.deactivate?.status === 'confirmed') throw new Error('The strategy is active again. Review the desk before continuing.')
    return 'deactivate'
  }
  if (desk.desk.registered) {
    if (draft.attempts.dock?.status === 'confirmed') throw new Error('The old strategy has been registered again. Review the desk before continuing.')
    return 'dock'
  }
  return 'configure'
}
