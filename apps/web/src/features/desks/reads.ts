import { isAddressEqual, zeroAddress, type Address, type Hex } from 'viem'
import {
  aquaAbi,
  erc20Abi,
  hookAbi,
  midnightAbi,
  noteAbi,
  noteFactoryAbi,
  oracleAbi,
  routerAbi,
} from '../../lib/abis'
import { publicClient } from '../../lib/client'
import { CHAIN, CONTRACTS, supportsMarketChain, MATURITY_BUFFER_SECONDS, WAD, ZERO_BYTES32 } from '../../lib/contracts'
import { decodeYieldSpaceParams } from '../../lib/curve'
import { scanDeskHistory, validateHookCode } from '../../lib/discovery'
import { getRuntimeEnvironment } from '../../lib/environment'
import {
  getKnownDeskAddresses,
  registerKnownDeskAddress,
  registerKnownMarketId,
  registerKnownNoteAddress,
} from './storage'
import type {
  CollateralOption,
  DeskSnapshot,
  MidnightMarket,
  NotePositionState,
  TokenMeta,
} from './types'

const tokenMetaCache = new Map<string, Promise<TokenMeta>>()

export async function readTokenMeta(address: Address): Promise<TokenMeta> {
  const scopeKey = getRuntimeEnvironment().scopeKey
  const cacheKey = `${scopeKey}:${address.toLowerCase()}`
  const existing = tokenMetaCache.get(cacheKey)
  if (existing) return existing

  const promise = (async (): Promise<TokenMeta> => {
    const [decRes, symRes, nameRes] = await Promise.allSettled([
      publicClient.readContract({ address, abi: erc20Abi, functionName: 'decimals' }),
      publicClient.readContract({ address, abi: erc20Abi, functionName: 'symbol' }),
      publicClient.readContract({ address, abi: erc20Abi, functionName: 'name' }),
    ])
    if (decRes.status !== 'fulfilled') {
      throw new Error(`Token metadata unavailable for ${address}.`)
    }
    return {
      address,
      decimals: Number(decRes.value),
      symbol:
        symRes.status === 'fulfilled' && symRes.value
          ? symRes.value
          : `${address.slice(0, 6)}…${address.slice(-4)}`,
      name: nameRes.status === 'fulfilled' && nameRes.value ? nameRes.value : 'ERC20 Token',
    }
  })()

  tokenMetaCache.set(cacheKey, promise)
  try {
    return await promise
  } catch (error) {
    tokenMetaCache.delete(cacheKey)
    throw error
  }
}

async function readCollateralOptions(
  market: MidnightMarket,
  blockNumber: bigint,
): Promise<CollateralOption[]> {
  const at = { blockNumber }
  return Promise.all(
    market.collateralParams.map(async (cp, index) => {
      const [token, priceRes] = await Promise.all([
        readTokenMeta(cp.token),
        publicClient
          .readContract({ address: cp.oracle, abi: oracleAbi, functionName: 'price', ...at })
          .catch(() => 0n),
      ])
      return {
        index,
        token,
        lltv: cp.lltv,
        liquidationCursor: cp.liquidationCursor,
        oracle: cp.oracle,
        oraclePrice: priceRes,
      }
    }),
  )
}

export function marketRestriction(market: MidnightMarket, timestamp: bigint, hasNote = false) {
  let ineligibleReason: string | null = null
  if (market.chainId !== BigInt(CHAIN.id) && !(hasNote && supportsMarketChain(market.chainId))) {
    ineligibleReason = `Market targets unsupported chain ${market.chainId.toString()}.`
  } else if (!isAddressEqual(market.midnight, CONTRACTS.midnight)) {
    ineligibleReason = 'Market belongs to a different Midnight deployment.'
  } else if (market.enterGate !== zeroAddress || market.liquidatorGate !== zeroAddress) {
    ineligibleReason = 'Gated Midnight markets are not supported by MoongladeNoteFactory.'
  } else if (market.collateralParams.length === 0) {
    ineligibleReason = 'Market has no collateral parameters configured.'
  } else if (timestamp >= market.maturity) {
    ineligibleReason = 'Market has already matured.'
  } else if (timestamp >= market.maturity - BigInt(MATURITY_BUFFER_SECONDS)) {
    ineligibleReason = 'Market is within the 24-hour pre-maturity cutoff.'
  }

  return ineligibleReason
}

export async function loadMidnightMarket(marketId: Hex): Promise<{
  marketId: Hex
  market: MidnightMarket
  loanToken: TokenMeta
  collaterals: CollateralOption[]
  existingNote: Address | null
  eligible: boolean
  ineligibleReason: string | null
  timestamp: bigint
  blockNumber: bigint
}> {
  const block = await publicClient.getBlock()
  const at = { blockNumber: block.number }
  const market = (await publicClient.readContract({
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'toMarket',
    args: [marketId],
    ...at,
  })) as MidnightMarket

  if (market.midnight === zeroAddress || market.loanToken === zeroAddress) {
    throw new Error('Midnight market not found for this ID.')
  }

  const [loanToken, collaterals, noteAddress] = await Promise.all([
    readTokenMeta(market.loanToken),
    readCollateralOptions(market, block.number),
    publicClient.readContract({
      address: CONTRACTS.factory,
      abi: noteFactoryAbi,
      functionName: 'notes',
      args: [marketId],
      ...at,
    }),
  ])

  const ineligibleReason = marketRestriction(market, block.timestamp, noteAddress !== zeroAddress)
  const existingNote = noteAddress !== zeroAddress ? noteAddress : null
  if (existingNote) registerKnownNoteAddress(existingNote)
  registerKnownMarketId(marketId)

  return {
    marketId,
    market,
    loanToken,
    collaterals,
    existingNote,
    eligible: ineligibleReason === null,
    ineligibleReason,
    timestamp: block.timestamp,
    blockNumber: block.number,
  }
}

export async function loadDeskSnapshot(
  hookAddress: Address,
  account?: Address,
  selectedBlock?: { number: bigint; timestamp: bigint },
  borrowerIndex?: number,
): Promise<DeskSnapshot> {
  const block = selectedBlock ?? (await publicClient.getBlock())
  const at = { blockNumber: block.number }

  await validateHookCode(hookAddress, block.number)

  const [
    maker,
    noteAddress,
    loanTokenAddr,
    midnightAddr,
    aquaAddr,
    routerAddr,
    order,
    active,
    registered,
    curveCfg,
    riskCfg,
    strategyHash,
  ] = await Promise.all([
    publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'maker', ...at }),
    publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'note', ...at }),
    publicClient.readContract({
      address: hookAddress,
      abi: hookAbi,
      functionName: 'loanToken',
      ...at,
    }),
    publicClient.readContract({
      address: hookAddress,
      abi: hookAbi,
      functionName: 'midnight',
      ...at,
    }),
    publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'aqua', ...at }),
    publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'router', ...at }),
    publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'order', ...at }),
    publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'active', ...at }),
    publicClient.readContract({
      address: hookAddress,
      abi: hookAbi,
      functionName: 'isRegistered',
      ...at,
    }),
    publicClient.readContract({
      address: hookAddress,
      abi: hookAbi,
      functionName: 'curveConfig',
      ...at,
    }),
    publicClient.readContract({
      address: hookAddress,
      abi: hookAbi,
      functionName: 'riskConfig',
      ...at,
    }),
    publicClient.readContract({
      address: hookAddress,
      abi: hookAbi,
      functionName: 'strategyHash',
      ...at,
    }),
  ])

  if (
    !isAddressEqual(routerAddr, CONTRACTS.router) ||
    !isAddressEqual(aquaAddr, CONTRACTS.aqua) ||
    !isAddressEqual(midnightAddr, CONTRACTS.midnight)
  ) {
    throw new Error('This hook does not point to Moonglade’s canonical Base router, Aqua, and Midnight.')
  }

  const [market, marketId, maturity, totalSupply, rawTotalAssets, rawPayout, canonicalNote] =
    await Promise.all([
      publicClient.readContract({ address: noteAddress, abi: noteAbi, functionName: 'market', ...at }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'marketId',
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'maturity',
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'totalSupply',
        ...at,
      }),
      publicClient
        .readContract({ address: noteAddress, abi: noteAbi, functionName: 'totalAssets', ...at })
        .catch(() => 0n),
      publicClient
        .readContract({ address: noteAddress, abi: noteAbi, functionName: 'payoutPerShare', ...at })
        .catch(() => 0n),
      publicClient.readContract({
        address: CONTRACTS.factory,
        abi: noteFactoryAbi,
        functionName: 'isMoongladeNote',
        args: [noteAddress],
        ...at,
      }),
    ])

  if (!isAddressEqual(market.loanToken, loanTokenAddr) || !supportsMarketChain(market.chainId)) {
    throw new Error('Note market metadata does not match this hook and network.')
  }

  if (!canonicalNote || (!isAddressEqual(maker, order.maker) && active)) {
    throw new Error('Unexpected note registration or order maker.')
  }

  const configured = strategyHash !== ZERO_BYTES32 && curveCfg.curve !== zeroAddress
  if (configured) {
    const canonicalHash = await publicClient.readContract({
      address: CONTRACTS.router,
      abi: routerAbi,
      functionName: 'hash',
      args: [order],
      ...at,
    })
    if (canonicalHash !== strategyHash) {
      throw new Error('Desk order hash mismatch on chain.')
    }
  }

  const [loanToken, noteToken, collateralOptions] = await Promise.all([
    readTokenMeta(loanTokenAddr),
    readTokenMeta(noteAddress),
    readCollateralOptions(market as MidnightMarket, block.number),
  ])

  const makerIndex = configured ? Number(riskCfg.collateralIndex) : 0
  const makerCollateral = collateralOptions[makerIndex]
  const selectedIdx = borrowerIndex ?? makerIndex
  const selectedCollateral = collateralOptions[selectedIdx]
  if (!makerCollateral || !selectedCollateral) {
    throw new Error('No collateral options configured on Midnight market.')
  }

  const [
    rateRes,
    aquaBalances,
    makerWalletCash,
    makerWalletNotes,
    makerWalletCollateral,
    makerDebt,
    makerPosView,
    makerAllCollaterals,
    makerHookAuth,
    makerRatifierAuth,
    aquaLoanAllowance,
    aquaNoteAllowance,
    hookLoanAllowance,
    hookNoteAllowance,
    hookCollateralAllowance,
    notePosView,
    midnightLoanBalance,
    midnightWithdrawable,
    tickSpacing,
  ] = await Promise.all([
    active && registered
      ? publicClient
          .readContract({
            address: hookAddress,
            abi: hookAbi,
            functionName: 'currentRate',
            ...at,
          })
          .catch(() => 0n)
      : Promise.resolve(0n),
    registered && strategyHash !== ZERO_BYTES32
      ? publicClient
          .readContract({
            address: CONTRACTS.aqua,
            abi: aquaAbi,
            functionName: 'safeBalances',
            args: [maker, CONTRACTS.router, strategyHash, loanTokenAddr, noteAddress],
            ...at,
          })
          .catch(() => [0n, 0n] as const)
      : Promise.resolve([0n, 0n] as const),
    publicClient.readContract({
      address: loanTokenAddr,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [maker],
      ...at,
    }),
    publicClient.readContract({
      address: noteAddress,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [maker],
      ...at,
    }),
    publicClient.readContract({
      address: makerCollateral.token.address,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [maker],
      ...at,
    }),
    publicClient.readContract({
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'debt',
      args: [marketId, maker],
      ...at,
    }),
    publicClient.readContract({
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'updatePositionView',
      args: [market, marketId, maker],
      ...at,
    }),
    Promise.all(
      collateralOptions.map((opt) =>
        publicClient.readContract({
          address: CONTRACTS.midnight,
          abi: midnightAbi,
          functionName: 'collateral',
          args: [marketId, maker, BigInt(opt.index)],
          ...at,
        }),
      ),
    ),
    publicClient.readContract({
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'isAuthorized',
      args: [maker, hookAddress],
      ...at,
    }),
    publicClient.readContract({
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'isAuthorized',
      args: [maker, CONTRACTS.ratifier],
      ...at,
    }),
    publicClient.readContract({
      address: loanTokenAddr,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [maker, CONTRACTS.aqua],
      ...at,
    }),
    publicClient.readContract({
      address: noteAddress,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [maker, CONTRACTS.aqua],
      ...at,
    }),
    publicClient.readContract({
      address: loanTokenAddr,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [maker, hookAddress],
      ...at,
    }),
    publicClient.readContract({
      address: noteAddress,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [maker, hookAddress],
      ...at,
    }),
    publicClient.readContract({
      address: makerCollateral.token.address,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [maker, hookAddress],
      ...at,
    }),
    publicClient.readContract({
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'updatePositionView',
      args: [market, marketId, noteAddress],
      ...at,
    }),
    publicClient.readContract({
      address: loanTokenAddr,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [CONTRACTS.midnight],
      ...at,
    }),
    publicClient.readContract({
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'withdrawable',
      args: [marketId],
      ...at,
    }),
    publicClient.readContract({
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'tickSpacing',
      args: [marketId],
      ...at,
    }),
  ])

  const maturityNum = Number(maturity)
  const cutoffAt = maturityNum - MATURITY_BUFFER_SECONDS
  const nowSec = Number(block.timestamp)
  const isMatured = nowSec >= maturityNum
  const isCutoff = nowSec >= cutoffAt && !isMatured
  const yieldSpaceParams = decodeYieldSpaceParams(curveCfg.data)
  const isYieldSpace =
    isAddressEqual(curveCfg.curve, CONTRACTS.yieldSpace) && yieldSpaceParams !== null

  const payout = totalSupply === 0n ? WAD : rawPayout
  const feeBps = yieldSpaceParams?.feeBps ?? 0

  let user: DeskSnapshot['user'] = {
    loanBalance: 0n,
    noteBalance: 0n,
    collateralBalance: 0n,
    postedCollateral: 0n,
    allCollaterals: collateralOptions.map(() => 0n),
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
  }

  if (account) {
    const [
      loanBalance,
      noteBalance,
      collateralBalance,
      userAllCollaterals,
      userDebt,
      userPosView,
      loanToRouterAllowance,
      noteToRouterAllowance,
      collateralToMidnightAllowance,
      loanToMidnightAllowance,
      ratifierAuthorized,
      hookAuthorized,
      mintAllowance,
    ] = await Promise.all([
      publicClient.readContract({
        address: loanTokenAddr,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [account],
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [account],
        ...at,
      }),
      publicClient.readContract({
        address: selectedCollateral.token.address,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [account],
        ...at,
      }),
      Promise.all(
        collateralOptions.map((opt) =>
          publicClient.readContract({
            address: CONTRACTS.midnight,
            abi: midnightAbi,
            functionName: 'collateral',
            args: [marketId, account, BigInt(opt.index)],
            ...at,
          }),
        ),
      ),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'debt',
        args: [marketId, account],
        ...at,
      }),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'updatePositionView',
        args: [market, marketId, account],
        ...at,
      }),
      publicClient.readContract({
        address: loanTokenAddr,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account, CONTRACTS.router],
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account, CONTRACTS.router],
        ...at,
      }),
      publicClient.readContract({
        address: selectedCollateral.token.address,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account, CONTRACTS.midnight],
        ...at,
      }),
      publicClient.readContract({
        address: loanTokenAddr,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account, CONTRACTS.midnight],
        ...at,
      }),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'isAuthorized',
        args: [account, CONTRACTS.ratifier],
        ...at,
      }),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'isAuthorized',
        args: [account, hookAddress],
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'borrowAllowances',
        args: [account, hookAddress],
        ...at,
      }),
    ])

    user = {
      loanBalance,
      noteBalance,
      collateralBalance,
      postedCollateral: userAllCollaterals[selectedIdx] ?? 0n,
      allCollaterals: userAllCollaterals,
      debt: userDebt,
      credit: userPosView[0],
      pendingFee: userPosView[1],
      loanToRouterAllowance,
      noteToRouterAllowance,
      collateralToMidnightAllowance,
      loanToMidnightAllowance,
      ratifierAuthorized,
      hookAuthorized,
      mintAllowance,
    }
  }

  registerKnownDeskAddress(hookAddress)
  registerKnownNoteAddress(noteAddress)
  registerKnownMarketId(marketId)

  return {
    hookAddress,
    maker,
    noteAddress,
    marketId,
    market: market as MidnightMarket,
    loanToken,
    noteToken,
    collateralToken: selectedCollateral.token,
    collateralOptions,
    selectedCollateralIndex: selectedIdx,
    oracle: selectedCollateral.oracle,
    oraclePrice: selectedCollateral.oraclePrice,
    lltv: selectedCollateral.lltv,
    order,
    curve: curveCfg.curve,
    curveData: curveCfg.data,
    yieldSpaceParams,
    curveName: isYieldSpace ? 'YieldSpace' : 'Custom curve',
    strategyHash,
    riskConfig: riskCfg,
    desk: {
      rate: (Number(rateRes) / 1e18) * 100,
      feeBps,
      maturity: maturityNum,
      cutoffAt,
      active,
      registered,
      configured,
      isCutoff,
      isMatured,
      open: active && registered && !isCutoff && !isMatured,
      canonicalNote,
    },
    budgets: {
      cashBudget: aquaBalances[0],
      noteBudget: aquaBalances[1],
      makerWalletCash,
      makerWalletNotes,
      makerWalletCollateral,
    },
    makerPosition: {
      debt: makerDebt,
      credit: makerPosView[0],
      pendingFee: makerPosView[1],
      postedCollateral: makerAllCollaterals[makerIndex] ?? 0n,
      allCollaterals: makerAllCollaterals,
      allowances: {
        hookAuthorized: makerHookAuth,
        ratifierAuthorized: makerRatifierAuth,
        aquaLoanAllowance,
        aquaNoteAllowance,
        hookLoanAllowance,
        hookNoteAllowance,
        hookCollateralAllowance,
      },
    },
    noteState: {
      totalSupply,
      totalAssets: rawTotalAssets,
      credit: notePosView[0],
      pendingFee: notePosView[1],
      payout,
      midnightLoanBalance,
      midnightWithdrawable,
      tickSpacing,
    },
    user,
    timestamp: block.timestamp,
    blockNumber: block.number,
    loadedAt: Date.now(),
  }
}

export async function loadNoteRedemptionState(
  noteAddress: Address,
  account?: Address,
): Promise<NotePositionState> {
  const block = await publicClient.getBlock()
  const at = { blockNumber: block.number }

  const [market, marketId, maturity, loanAddr, totalSupply, rawTotalAssets, rawPayout, canonical] =
    await Promise.all([
      publicClient.readContract({ address: noteAddress, abi: noteAbi, functionName: 'market', ...at }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'marketId',
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'maturity',
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'loanToken',
        ...at,
      }),
      publicClient.readContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'totalSupply',
        ...at,
      }),
      publicClient
        .readContract({ address: noteAddress, abi: noteAbi, functionName: 'totalAssets', ...at })
        .catch(() => 0n),
      publicClient
        .readContract({ address: noteAddress, abi: noteAbi, functionName: 'payoutPerShare', ...at })
        .catch(() => 0n),
      publicClient.readContract({
        address: CONTRACTS.factory,
        abi: noteFactoryAbi,
        functionName: 'isMoongladeNote',
        args: [noteAddress],
        ...at,
      }),
    ])

  const [loanToken, noteToken, collaterals, notePosView, midnightLoanBalance, midnightWithdrawable] =
    await Promise.all([
      readTokenMeta(loanAddr),
      readTokenMeta(noteAddress),
      readCollateralOptions(market as MidnightMarket, block.number),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'updatePositionView',
        args: [market, marketId, noteAddress],
        ...at,
      }),
      publicClient.readContract({
        address: loanAddr,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [CONTRACTS.midnight],
        ...at,
      }),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'withdrawable',
        args: [marketId],
        ...at,
      }),
    ])

  const maturityNum = Number(maturity)
  const cutoffAt = maturityNum - MATURITY_BUFFER_SECONDS
  const nowSec = Number(block.timestamp)
  const isMatured = nowSec >= maturityNum
  const isCutoff = nowSec >= cutoffAt && !isMatured
  const payoutPerShare = totalSupply === 0n ? WAD : rawPayout

  let user: NotePositionState['user'] = {
    noteBalance: 0n,
    loanBalance: 0n,
    loanToMidnightAllowance: 0n,
    debt: 0n,
    credit: 0n,
    pendingFee: 0n,
    postedCollaterals: collaterals.map(() => 0n),
    isHealthy: true,
    estimatedRedeemAssets: 0n,
    redeemSimulatable: false,
    redeemSimulatedAssets: null,
    redeemSimError: null,
  }

  if (account) {
    const [
      noteBalance,
      loanBalance,
      loanToMidnightAllowance,
      debt,
      posView,
      postedCollaterals,
      isHealthy,
    ] = await Promise.all([
      publicClient.readContract({
        address: noteAddress,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [account],
        ...at,
      }),
      publicClient.readContract({
        address: loanAddr,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [account],
        ...at,
      }),
      publicClient.readContract({
        address: loanAddr,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account, CONTRACTS.midnight],
        ...at,
      }),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'debt',
        args: [marketId, account],
        ...at,
      }),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'updatePositionView',
        args: [market, marketId, account],
        ...at,
      }),
      Promise.all(
        collaterals.map((c) =>
          publicClient.readContract({
            address: CONTRACTS.midnight,
            abi: midnightAbi,
            functionName: 'collateral',
            args: [marketId, account, BigInt(c.index)],
            ...at,
          }),
        ),
      ),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'isHealthy',
        args: [market, marketId, account],
        ...at,
      }),
    ])

    const estimatedRedeemAssets =
      totalSupply > 0n && noteBalance > 0n ? (noteBalance * notePosView[0]) / totalSupply : 0n

    let redeemSimulatable = false
    let redeemSimulatedAssets: bigint | null = null
    let redeemSimError: string | null = null

    if (isMatured && noteBalance > 0n) {
      try {
        const sim = await publicClient.simulateContract({
          address: noteAddress,
          abi: noteAbi,
          functionName: 'redeem',
          args: [noteBalance, account],
          account,
          blockNumber: block.number,
        })
        redeemSimulatable = true
        redeemSimulatedAssets = sim.result
      } catch (err) {
        redeemSimulatable = false
        redeemSimError = err instanceof Error ? err.message : 'Redemption simulation reverted.'
      }
    }

    user = {
      noteBalance,
      loanBalance,
      loanToMidnightAllowance,
      debt,
      credit: posView[0],
      pendingFee: posView[1],
      postedCollaterals,
      isHealthy,
      estimatedRedeemAssets,
      redeemSimulatable,
      redeemSimulatedAssets,
      redeemSimError,
    }
  }

  registerKnownNoteAddress(noteAddress)

  return {
    noteAddress,
    canonical,
    marketId,
    market: market as MidnightMarket,
    maturity: maturityNum,
    cutoffAt,
    isCutoff,
    isMatured,
    loanToken,
    noteToken,
    collaterals,
    totalSupply,
    totalAssets: rawTotalAssets,
    payoutPerShare,
    noteCredit: notePosView[0],
    notePendingFee: notePosView[1],
    midnightLoanBalance,
    midnightWithdrawable,
    timestamp: block.timestamp,
    blockNumber: block.number,
    loadedAt: Date.now(),
    user,
  }
}

export async function discoverAllDesks() {
  const history = await scanDeskHistory()
  for (const note of history.notes) registerKnownNoteAddress(note)
  const uniqueHooks = [
    ...new Set(
      [
        ...getKnownDeskAddresses(),
        ...history.events.flatMap((event) => (event.hook ? [event.hook] : [])),
      ].map((address) => address.toLowerCase() as Address),
    ),
  ]
  const block = await publicClient.getBlock({ blockNumber: BigInt(history.tip) })
  const results = await Promise.allSettled(
    uniqueHooks.map((addr) => loadDeskSnapshot(addr, undefined, block)),
  )
  const desks: DeskSnapshot[] = []
  const failed: Array<{ hookAddress: Address; reason: string }> = []

  results.forEach((res, idx) => {
    const hookAddress = uniqueHooks[idx]
    if (res.status === 'fulfilled') {
      desks.push(res.value)
    } else {
      failed.push({
        hookAddress,
        reason: res.reason instanceof Error ? res.reason.message : 'Unable to load desk state.',
      })
    }
  })

  return { desks, failed, history }
}
