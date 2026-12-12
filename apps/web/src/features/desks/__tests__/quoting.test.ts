import { describe, expect, it } from 'vitest'
import { zeroAddress, type Address, type Hex } from 'viem'
import { ORACLE_PRICE_SCALE, WAD } from '../../../lib/contracts'
import { aggregateMakerExposure, borrowingCapacity, estimatedClaim, validateDeskTrade } from '../quoting'
import type { DeskQuote, DeskSnapshot } from '../types'

const MAKER: Address = '0x51eb000000000000000000000000000000005282'
const MARKET_ID: Hex = `0x${'22'.repeat(32)}`

function makeSnapshot(overrides: Partial<DeskSnapshot> = {}): DeskSnapshot {
  const loanToken = { address: zeroAddress, decimals: 6, symbol: 'USDC', name: 'USD Coin' }
  const noteToken = { address: zeroAddress, decimals: 6, symbol: 'mgNOTE', name: 'Moonglade Note' }
  const collateralToken = { address: zeroAddress, decimals: 18, symbol: 'WETH', name: 'Wrapped Ether' }

  const base: DeskSnapshot = {
    hookAddress: '0x4c448fB2E4966d653F5A70Bb1eDd58EF926Cac1b',
    maker: MAKER,
    noteAddress: '0x1c98484DD2F116219fE919af98A7DC1568f1c7b1',
    marketId: MARKET_ID,
    market: {
      chainId: 8453n,
      midnight: zeroAddress,
      loanToken: zeroAddress,
      collateralParams: [],
      maturity: 1_800_000_000n,
      rcfThreshold: 0n,
      enterGate: zeroAddress,
      liquidatorGate: zeroAddress,
    },
    loanToken,
    noteToken,
    collateralToken,
    collateralOptions: [],
    selectedCollateralIndex: 0,
    oracle: zeroAddress,
    oraclePrice: 2000n * (ORACLE_PRICE_SCALE / 10n ** 12n), // ~2000 USDC per WETH scaled
    lltv: (86n * WAD) / 100n,
    order: { maker: MAKER, traits: 0n, data: '0x' },
    curve: zeroAddress,
    curveData: '0x',
    yieldSpaceParams: null,
    curveName: 'YieldSpace',
    strategyHash: `0x${'ab'.repeat(32)}`,
    riskConfig: {
      maxDebt: 100_000_000n,
      maxMintFront: 100_000_000n,
      maxBurnCost: 5_000_000n,
      collateralIndex: 0n,
      targetUtilization: (8n * WAD) / 10n,
      maxCollateral: 1n * WAD,
      autoBurn: true,
    },
    desk: {
      rate: 0.08,
      feeBps: 30,
      maturity: 1_800_000_000,
      cutoffAt: 1_799_913_600,
      active: true,
      registered: true,
      configured: true,
      isCutoff: false,
      isMatured: false,
      open: true,
      canonicalNote: true,
    },
    budgets: {
      cashBudget: 10_000_000n,
      noteBudget: 20_000_000n,
      makerWalletCash: 50_000_000n,
      makerWalletNotes: 0n,
      makerWalletCollateral: 1n * WAD,
    },
    makerPosition: {
      debt: 4_000_000n,
      credit: 0n,
      pendingFee: 0n,
      postedCollateral: 1n * WAD,
      allCollaterals: [1n * WAD],
      allowances: {
        hookAuthorized: true,
        ratifierAuthorized: true,
        aquaLoanAllowance: 100n,
        aquaNoteAllowance: 100n,
        hookLoanAllowance: 100n,
        hookNoteAllowance: 100n,
        hookCollateralAllowance: 100n,
      },
    },
    noteState: {
      totalSupply: 10n,
      totalAssets: 10n,
      credit: 10n,
      pendingFee: 0n,
      payout: WAD,
      midnightLoanBalance: 100n,
      midnightWithdrawable: 100n,
      tickSpacing: 1,
    },
    user: {
      loanBalance: 10_000_000n,
      noteBalance: 2_000_000n,
      collateralBalance: 2n * WAD,
      postedCollateral: 0n,
      allCollaterals: [0n],
      debt: 0n,
      credit: 0n,
      pendingFee: 0n,
      loanToRouterAllowance: 0n,
      noteToRouterAllowance: 0n,
      collateralToMidnightAllowance: 0n,
      loanToMidnightAllowance: 0n,
      ratifierAuthorized: false,
      hookAuthorized: false,
      mintAllowance: [0n, 0],
    },
    timestamp: 1_750_000_000n,
    blockNumber: 1n,
    loadedAt: 1_750_000_000_000,
  }

  return { ...base, ...overrides }
}

function makeQuote(overrides: Partial<DeskQuote> = {}): DeskQuote {
  return {
    amountIn: 5_000_000n,
    amountOut: 5_005_000n,
    minimumOutput: 4_980_000n,
    maximumInput: 5_000_000n,
    borrowUnits: 5_000_000n,
    projectedDebt: 5_000_000n,
    capacity: 1_720_000_000n,
    deadline: 1_750_001_200n,
    createdAt: 1_750_000_000_000,
    ...overrides,
  }
}

describe('desk quoting validation & maker aggregation', () => {
  it('validates lend and sell balances', () => {
    const snap = makeSnapshot()
    expect(validateDeskTrade(snap, makeQuote({ maximumInput: 20_000_000n }), 'lend', 0n)).toContain(
      'Insufficient USDC balance',
    )
    expect(validateDeskTrade(snap, makeQuote({ maximumInput: 1_000_000n }), 'lend', 0n)).toBeNull()
    expect(validateDeskTrade(snap, makeQuote({ maximumInput: 5_000_000n }), 'sell', 0n)).toContain(
      'only sell notes you already hold',
    )
  })

  it('enforces borrow oracle availability and 10% collateral headroom', () => {
    const snap = makeSnapshot()
    expect(
      validateDeskTrade(snap, makeQuote({ projectedDebt: 5_000_000n }), 'borrow', 1n * WAD),
    ).toBeNull()

    expect(
      validateDeskTrade(
        snap,
        makeQuote({ projectedDebt: 5_000_000_000n }), // > 90% of capacity
        'borrow',
        1n * WAD,
      ),
    ).toContain('10% collateral headroom')
  })

  it('aggregates sibling desks on the same (maker, market) without double-counting', () => {
    const deskA = makeSnapshot({ hookAddress: '0x1111111111111111111111111111111111111111' })
    const deskB = makeSnapshot({ hookAddress: '0x2222222222222222222222222222222222222222' })

    const exposures = aggregateMakerExposure([deskA, deskB])
    expect(exposures).toHaveLength(1)
    expect(exposures[0].desks).toHaveLength(2)
    expect(exposures[0].debt).toBe(4_000_000n)
    expect(exposures[0].postedCollateral).toBe(1n * WAD)
  })
})

it('values notes using current backing and rounds down to the loan token unit', () => {
  const snap = makeSnapshot()
  snap.noteState.payout = WAD * 9n / 10n
  expect(estimatedClaim(snap, 1_000_001n)).toBe(900_000n)
  snap.noteState.payout = 0n
  expect(estimatedClaim(snap, 1_000_001n)).toBe(0n)
})

it('counts each collateral once, applies individual LLTVs and rejects missing prices', () => {
  const snap = makeSnapshot()
  const first = { index: 0, token: snap.collateralToken, oracle: zeroAddress, liquidationCursor: 0n,
    oraclePrice: ORACLE_PRICE_SCALE, lltv: WAD / 2n }
  snap.collateralOptions = [first, { ...first, index: 1, oraclePrice: snap.oraclePrice, lltv: snap.lltv }]
  snap.selectedCollateralIndex = 1
  snap.user.allCollaterals = [3_000_001n, WAD]
  snap.user.postedCollateral = WAD
  expect(borrowingCapacity(snap, WAD)).toBe(3_441_500_000n)
  first.oraclePrice = 0n
  expect(validateDeskTrade(snap, makeQuote(), 'borrow', WAD)).toContain('oracle')
  snap.user.allCollaterals[0] = 0n
  expect(validateDeskTrade(snap, makeQuote(), 'borrow', WAD)).toBeNull()
})
