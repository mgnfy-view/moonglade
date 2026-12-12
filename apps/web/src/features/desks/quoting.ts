import { isAddressEqual, type Address } from 'viem'
import { noteAbi, routerAbi } from '../../lib/abis'
import { publicClient } from '../../lib/client'
import {
  BPS,
  CONTRACTS,
  DEADLINE_SECONDS,
  MAX_UINT128,
  MAX_UINT256,
  ORACLE_PRICE_SCALE,
  WAD,
  type TradeMode,
} from '../../lib/contracts'
import { encodeSwapOrder } from '../../lib/curve'
import { buildTakerTraits } from '../../lib/traits'
import type { DeskQuote, DeskSnapshot, SharedMakerExposure } from './types'

// Midnight floors each collateral's loan value and LLTV separately before summing.
export function borrowingCapacity(snapshot: DeskSnapshot, additional: bigint): bigint {
  const value = (amount: bigint, price: bigint, lltv: bigint) =>
    ((amount * price / ORACLE_PRICE_SCALE) * lltv) / WAD
  let capacity = value(snapshot.user.postedCollateral + additional, snapshot.oraclePrice, snapshot.lltv)
  for (const option of snapshot.collateralOptions) {
    if (option.index === snapshot.selectedCollateralIndex) continue
    const balance = snapshot.user.allCollaterals[option.index] ?? 0n
    if (balance > 0n) capacity += value(balance, option.oraclePrice, option.lltv)
  }
  return capacity
}

export async function quoteDeskSwap(
  snapshot: DeskSnapshot,
  account: Address,
  mode: TradeMode,
  amount: bigint,
  slippageBps: number,
): Promise<DeskQuote> {
  if (isAddressEqual(account, snapshot.order.maker)) {
    throw new Error('This wallet operates the desk. Use a separate wallet to trade with it.')
  }
  if (!snapshot.desk.active || !snapshot.desk.registered) {
    throw new Error('This maker desk is currently paused or unregistered on Aqua.')
  }
  if (snapshot.timestamp >= BigInt(snapshot.desk.cutoffAt)) {
    throw new Error('Trading closes one day before maturity. This market is closed.')
  }
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 1000) {
    throw new Error('Slippage must be between 0 and 1,000 basis points.')
  }
  if (amount <= 0n) {
    throw new Error('Enter an amount greater than zero.')
  }

  const exactIn = mode !== 'borrow'
  const tokenIn = mode === 'lend' ? snapshot.loanToken.address : snapshot.noteAddress
  const tokenOut = mode === 'lend' ? snapshot.noteAddress : snapshot.loanToken.address
  const deadline = snapshot.timestamp + BigInt(DEADLINE_SECONDS)
  const openThreshold = exactIn ? 0n : MAX_UINT256

  const [amountIn, amountOut] = await publicClient.readContract({
    address: CONTRACTS.router,
    abi: routerAbi,
    functionName: 'quote',
    account,
    args: [snapshot.order, tokenIn, tokenOut, amount, buildTakerTraits(exactIn, openThreshold, deadline)],
    blockNumber: snapshot.blockNumber,
  })

  const bps = BigInt(slippageBps)
  const minimumOutput = exactIn ? (amountOut * (BPS - bps)) / BPS : amountOut
  const maximumInput = exactIn ? amountIn : (amountIn * (BPS + bps) + BPS - 1n) / BPS
  const shortfall =
    mode === 'borrow' && maximumInput > snapshot.user.noteBalance
      ? maximumInput - snapshot.user.noteBalance
      : 0n
  const borrowUnits =
    shortfall > 0n
      ? await publicClient.readContract({
          address: snapshot.noteAddress,
          abi: noteAbi,
          functionName: 'previewMintUnits',
          args: [shortfall],
          blockNumber: snapshot.blockNumber,
        })
      : 0n

  if (borrowUnits > MAX_UINT128) {
    throw new Error('This mint exceeds the protocol unit limit.')
  }

  const newDebt = borrowUnits > snapshot.user.credit ? borrowUnits - snapshot.user.credit : 0n
  const capacity = borrowingCapacity(snapshot, 0n)

  return {
    amountIn,
    amountOut,
    minimumOutput,
    maximumInput,
    borrowUnits,
    projectedDebt: snapshot.user.debt + newDebt,
    capacity,
    deadline,
    createdAt: Date.now(),
  }
}

export function estimatedClaim(snapshot: DeskSnapshot, shares: bigint): bigint {
  return (shares * snapshot.noteState.payout) / WAD
}

/** Simple annualized yield implied by the quoted price and current per-share backing. */
export function executionApr(snapshot: DeskSnapshot, quote: DeskQuote, mode: TradeMode): string {
  const cash = mode === 'lend' ? quote.amountIn : quote.amountOut
  const shares = mode === 'lend' ? quote.amountOut : quote.amountIn
  const remaining = BigInt(snapshot.desk.maturity) - snapshot.timestamp
  if (cash <= 0n || remaining <= 0n || snapshot.noteState.payout <= 0n) return '—'
  const claim = estimatedClaim(snapshot, shares)
  const bps = ((claim - cash) * 10_000n * 31_536_000n) / (cash * remaining)
  return `${(Number(bps) / 100).toFixed(2)}%`
}

export function validateDeskTrade(
  snapshot: DeskSnapshot,
  quote: DeskQuote,
  mode: TradeMode,
  collateralAmount: bigint,
): string | null {
  if (mode === 'lend' && snapshot.user.loanBalance < quote.maximumInput) {
    return `Insufficient ${snapshot.loanToken.symbol} balance.`
  }
  if (mode === 'sell' && snapshot.user.noteBalance < quote.maximumInput) {
    return 'You can only sell notes you already hold.'
  }
  if (mode === 'borrow') {
    if (snapshot.user.collateralBalance < collateralAmount) {
      return `Insufficient ${snapshot.collateralToken.symbol} balance.`
    }
    if (snapshot.user.postedCollateral + collateralAmount > MAX_UINT128) {
      return 'Collateral exceeds the protocol limit.'
    }
    if (snapshot.oraclePrice <= 0n || snapshot.collateralOptions.some(option =>
      snapshot.user.allCollaterals[option.index] > 0n && option.oraclePrice <= 0n)) {
      return 'The collateral oracle is unavailable.'
    }
    const capacity = borrowingCapacity(snapshot, collateralAmount)
    if (quote.projectedDebt * BPS > capacity * 9000n) {
      return `Add more ${snapshot.collateralToken.symbol} or borrow less. Keep at least 10% collateral headroom.`
    }
  }
  return null
}

export function aggregateMakerExposure(desks: DeskSnapshot[]): SharedMakerExposure[] {
  const grouped = new Map<string, SharedMakerExposure>()

  for (const desk of desks) {
    const key = `${desk.maker.toLowerCase()}:${desk.marketId.toLowerCase()}`
    const existing = grouped.get(key)
    if (existing) {
      existing.desks.push(desk)
      continue
    }

    const capacity =
      (((desk.makerPosition.postedCollateral * desk.oraclePrice) / ORACLE_PRICE_SCALE) *
        desk.lltv) /
      WAD

    grouped.set(key, {
      key,
      maker: desk.maker,
      marketId: desk.marketId,
      marketLabel: `${desk.loanToken.symbol} / ${desk.collateralToken.symbol}`,
      loanToken: desk.loanToken,
      collateralToken: desk.collateralToken,
      lltv: desk.lltv,
      oraclePrice: desk.oraclePrice,
      debt: desk.makerPosition.debt,
      credit: desk.makerPosition.credit,
      pendingFee: desk.makerPosition.pendingFee,
      postedCollateral: desk.makerPosition.postedCollateral,
      capacity,
      walletCash: desk.budgets.makerWalletCash,
      walletNotes: desk.budgets.makerWalletNotes,
      walletCollateral: desk.budgets.makerWalletCollateral,
      desks: [desk],
    })
  }

  return Array.from(grouped.values())
}

export async function buildAquaShipCalldata(desk: DeskSnapshot) {
  return encodeSwapOrder(desk.order)
}
