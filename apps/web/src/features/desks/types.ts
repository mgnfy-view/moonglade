import type { Address, Hex } from 'viem'
import type { TradeMode } from '../../lib/contracts'
import type { SwapOrder, YieldSpaceParams } from '../../lib/curve'

export interface TokenMeta {
  address: Address
  decimals: number
  symbol: string
  name: string
}

export interface CollateralOption {
  index: number
  token: TokenMeta
  lltv: bigint
  liquidationCursor: bigint
  oracle: Address
  oraclePrice: bigint
}

export interface MidnightMarket {
  chainId: bigint
  midnight: Address
  loanToken: Address
  collateralParams: readonly {
    token: Address
    lltv: bigint
    liquidationCursor: bigint
    oracle: Address
  }[]
  maturity: bigint
  rcfThreshold: bigint
  enterGate: Address
  liquidatorGate: Address
}

export interface RiskConfig {
  maxDebt: bigint
  maxMintFront: bigint
  maxBurnCost: bigint
  collateralIndex: bigint
  targetUtilization: bigint
  maxCollateral: bigint
  autoBurn: boolean
}

export interface MakerSetupAllowances {
  hookAuthorized: boolean
  ratifierAuthorized: boolean
  aquaLoanAllowance: bigint
  aquaNoteAllowance: bigint
  hookLoanAllowance: bigint
  hookNoteAllowance: bigint
  hookCollateralAllowance: bigint
}

export interface DeskSnapshot {
  hookAddress: Address
  maker: Address
  noteAddress: Address
  marketId: Hex
  market: MidnightMarket
  loanToken: TokenMeta
  noteToken: TokenMeta
  collateralToken: TokenMeta
  collateralOptions: CollateralOption[]
  selectedCollateralIndex: number
  oracle: Address
  oraclePrice: bigint
  lltv: bigint
  order: SwapOrder
  curve: Address
  curveData: Hex
  yieldSpaceParams: YieldSpaceParams | null
  curveName: 'YieldSpace' | 'Custom curve'
  strategyHash: Hex
  riskConfig: RiskConfig
  desk: {
    rate: number
    feeBps: number
    maturity: number
    cutoffAt: number
    active: boolean
    registered: boolean
    configured: boolean
    isCutoff: boolean
    isMatured: boolean
    open: boolean
    canonicalNote: boolean
  }
  budgets: {
    cashBudget: bigint
    noteBudget: bigint
    makerWalletCash: bigint
    makerWalletNotes: bigint
    makerWalletCollateral: bigint
  }
  makerPosition: {
    debt: bigint
    credit: bigint
    pendingFee: bigint
    postedCollateral: bigint
    allCollaterals: bigint[]
    allowances: MakerSetupAllowances
  }
  noteState: {
    totalSupply: bigint
    totalAssets: bigint
    credit: bigint
    pendingFee: bigint
    payout: bigint
    midnightLoanBalance: bigint
    midnightWithdrawable: bigint
    tickSpacing: number
  }
  user: {
    loanBalance: bigint
    noteBalance: bigint
    collateralBalance: bigint
    postedCollateral: bigint
    allCollaterals: bigint[]
    debt: bigint
    credit: bigint
    pendingFee: bigint
    loanToRouterAllowance: bigint
    noteToRouterAllowance: bigint
    collateralToMidnightAllowance: bigint
    loanToMidnightAllowance: bigint
    ratifierAuthorized: boolean
    hookAuthorized: boolean
    mintAllowance: readonly [bigint, number]
  }
  timestamp: bigint
  blockNumber: bigint
  loadedAt: number
}

export interface DeskQuote {
  amountIn: bigint
  amountOut: bigint
  minimumOutput: bigint
  maximumInput: bigint
  borrowUnits: bigint
  projectedDebt: bigint
  capacity: bigint
  deadline: bigint
  createdAt: number
}

export interface NotePositionState {
  noteAddress: Address
  canonical: boolean
  marketId: Hex
  market: MidnightMarket
  maturity: number
  cutoffAt: number
  isCutoff: boolean
  isMatured: boolean
  loanToken: TokenMeta
  noteToken: TokenMeta
  collaterals: CollateralOption[]
  totalSupply: bigint
  totalAssets: bigint
  payoutPerShare: bigint
  noteCredit: bigint
  notePendingFee: bigint
  midnightLoanBalance: bigint
  midnightWithdrawable: bigint
  timestamp: bigint
  blockNumber: bigint
  loadedAt: number
  user: {
    noteBalance: bigint
    loanBalance: bigint
    loanToMidnightAllowance: bigint
    debt: bigint
    credit: bigint
    pendingFee: bigint
    postedCollaterals: bigint[]
    isHealthy: boolean
    estimatedRedeemAssets: bigint
    redeemSimulatable: boolean
    redeemSimulatedAssets: bigint | null
    redeemSimError: string | null
  }
}

export interface SharedMakerExposure {
  key: string
  maker: Address
  marketId: Hex
  marketLabel: string
  loanToken: TokenMeta
  collateralToken: TokenMeta
  lltv: bigint
  oraclePrice: bigint
  debt: bigint
  credit: bigint
  pendingFee: bigint
  postedCollateral: bigint
  capacity: bigint
  walletCash: bigint
  walletNotes: bigint
  walletCollateral: bigint
  desks: DeskSnapshot[]
}

export interface MakerWizardDraft {
  id: string
  marketId: Hex
  noteAddress?: Address
  hookAddress?: Address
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
  txHashes: Record<string, Hex>
  updatedAt: number
}

export type { TradeMode }
