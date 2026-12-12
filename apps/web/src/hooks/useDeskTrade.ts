import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { decodeEventLog, encodeFunctionData, isAddressEqual, parseAbi, type Address, type Hex } from 'viem'
import {
  borrowRecoveryKey, checkHashlessRejection, confirmBorrowStep, readBorrowRecovery, reconcileBorrow,
  remainingBorrowCollateral, useBorrowRecovery, verifyBorrowReceipts, walletRejected, withBorrowLock, writeBorrowRecovery,
  type BorrowRecovery,
} from '../features/desks/borrowRecovery'
import { borrowingCapacity } from '../features/desks/quoting'
import { useActiveWallet } from './useActiveWallet'
import type { ReceiptPayload } from '../components/shared/TxReceiptModal'
import { erc20Abi, midnightAbi, noteAbi, routerAbi } from '../lib/abis'
import { getPublicClient, publicClient } from '../lib/client'
import { queryKeys } from '../lib/queryKeys'
import {
  CHAIN,
  CONTRACTS,
  QUOTE_FRESHNESS_MS,
  type TradeMode,
} from '../lib/contracts'
import { formatTokenAmount, parseAmount } from '../lib/curve'
import {
  loadDeskSnapshot,
  quoteDeskSwap,
  validateDeskTrade,
  type DeskQuote,
  type DeskSnapshot,
} from '../lib/desks'
import { getRuntimeEnvironment } from '../lib/environment'
import { friendlyError } from '../lib/errors'
import { buildTakerTraits } from '../lib/traits'
import { sendContractTx, TransactionReplacedError, type ContractWriteSpec, type TxStepItem } from '../lib/tx'

const SWAP_EVENTS = parseAbi([
  'event Swapped(bytes32 orderHash, address maker, address taker, address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut)',
])

export function useDeskTrade({
  hookAddress,
  mode,
  amount: enteredAmount,
  collateralAmount: enteredCollateral,
  collateralIndex,
  slippageBps: enteredSlippage,
}: {
  hookAddress: Address
  mode: TradeMode
  amount: string
  collateralAmount: string
  collateralIndex?: number
  slippageBps: number
}) {
  const { address, chainId, isConnected, wallet, switchChainAsync } = useActiveWallet()
  const queryClient = useQueryClient()

  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [activeStepId, setActiveStepId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<Hex>()
  const [completedIds, setCompletedIds] = useState<string[]>([])
  const [stepHashes, setStepHashes] = useState<Record<string, Hex>>({})
  const [receiptModal, setReceiptModal] = useState<ReceiptPayload | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const environment = getRuntimeEnvironment().scopeKey
  const recoveryKey = address && chainId === CHAIN.id
    ? borrowRecoveryKey(environment, chainId, address, hookAddress) : null
  const { recovery, storageError } = useBorrowRecovery(recoveryKey)
  const intent = mode === 'borrow' ? recovery?.intent : undefined
  // Persisting the first approval must not change the index or invalidate the running trade.
  const selectedIndex = mode === 'borrow' ? intent?.collateralIndex ?? collateralIndex ?? 0 : undefined
  const amount = intent?.amount ?? enteredAmount
  const collateralAmount = intent?.collateralAmount ?? enteredCollateral
  const slippageBps = intent?.slippageBps ?? enteredSlippage

  const lock = useRef(false)
  const context = `${environment}:${hookAddress}:${address ?? ''}:${chainId ?? ''}:${mode}:${selectedIndex}:${amount}:${collateralAmount}:${slippageBps}`
  const [prevContext, setPrevContext] = useState(context)
  if (prevContext !== context) {
    setPrevContext(context)
    setActionError(null)
    setStatus('')
    setActiveStepId(null)
    setTxHash(undefined)
    setCompletedIds([])
    setStepHashes({})
    setReceiptModal(null)
  }

  const latestContext = useRef(context)
  useEffect(() => {
    latestContext.current = context
    return () => { latestContext.current = '' }
  }, [context])

  const isWrongChain = isConnected && chainId !== CHAIN.id

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000)
    return () => window.clearInterval(timer)
  }, [])

  const snapshotQuery = useQuery({
    queryKey: [...queryKeys.desks.detail(hookAddress, address), selectedIndex ?? 'default'],
    queryFn: () => loadDeskSnapshot(hookAddress, address, undefined, selectedIndex),
    enabled: !busy,
    staleTime: 10_000,
    refetchInterval: 15_000,
    retry: 1,
  })

  const snapshot = snapshotQuery.data
  const makerError =
    address && snapshot && isAddressEqual(address, snapshot.order.maker)
      ? 'This wallet operates the desk. Use a separate wallet to trade with it.'
      : null

  const inputDecimals = snapshot
    ? mode === 'sell'
      ? snapshot.noteToken.decimals
      : snapshot.loanToken.decimals
    : 6
  const collateralDecimals = snapshot?.collateralToken.decimals ?? 18

  let parsedAmount = 0n
  let parsedCollateral = 0n
  let inputError: string | null = null
  try {
    parsedAmount = snapshot ? parseAmount(amount, inputDecimals) : 0n
    parsedCollateral =
      snapshot && mode === 'borrow' ? parseAmount(collateralAmount, collateralDecimals) : 0n
  } catch (err) {
    inputError = friendlyError(err)
  }

  const quoteAccount = address ?? ('0x000000000000000000000000000000000000dEaD' as Address)

  const quoteQuery = useQuery({
    queryKey: [...queryKeys.desks.quote(
      hookAddress,
      snapshot?.strategyHash,
      quoteAccount,
      mode,
      parsedAmount,
      slippageBps,
      snapshot?.blockNumber,
    ), selectedIndex ?? 'default'],
    queryFn: () => quoteDeskSwap(snapshot!, quoteAccount, mode, parsedAmount, slippageBps),
    enabled:
      !!snapshot &&
      !isWrongChain &&
      !busy &&
      !inputError &&
      !makerError &&
      parsedAmount > 0n &&
      snapshot.desk.open,
    staleTime: 10_000,
    retry: false,
  })

  const quote = quoteQuery.data
  const stale = !!snapshot && now - snapshot.loadedAt > QUOTE_FRESHNESS_MS
  const staleQuote = !!quote && now - quote.createdAt > QUOTE_FRESHNESS_MS
  const collateralToSupply = mode === 'borrow' ? remainingBorrowCollateral(recovery, parsedCollateral) : 0n
  const recoveryError = intent && snapshot && (
    intent.strategyHash !== snapshot.strategyHash || intent.marketId !== snapshot.marketId ||
    intent.collateralIndex !== snapshot.selectedCollateralIndex
  ) ? 'The desk changed since this borrow began. End the saved borrow and review new terms.' : null
  // During setup the journal can reflect a deposit before the snapshot does.
  const reviewingTrade = !busy && !receiptModal && !(mode === 'borrow' && recovery?.confirmed.swap)
  const tradeError =
    snapshot && quote && isConnected && reviewingTrade
      ? validateDeskTrade(snapshot, quote, mode, collateralToSupply)
      : null

  const error =
    actionError ||
    (mode === 'borrow' && (storageError || recoveryError)) ||
    makerError ||
    inputError ||
    (snapshotQuery.error ? friendlyError(snapshotQuery.error) : null) ||
    (quoteQuery.error ? friendlyError(quoteQuery.error) : null) ||
    tradeError ||
    (stale || staleQuote ? 'Market data is stale. Refresh before continuing.' : null)

  const steps: TxStepItem[] = []
  const pushStep = (id: string, label: string, alreadyDone: boolean, detail?: string) => {
    steps.push({
      id,
      label,
      detail,
      done: alreadyDone || (busy && completedIds.includes(id)),
      active: busy && activeStepId === id,
      txHash: stepHashes[id] ?? (mode === 'borrow' ? recovery?.confirmed[id] : undefined),
    })
  }

  if (snapshot && quote) {
    const loanSym = snapshot.loanToken.symbol
    const collSym = snapshot.collateralToken.symbol

    if (mode !== 'lend' && snapshot.user.hookAuthorized) {
      pushStep(
        'revoke-hook',
        'Revoke blanket hook authority',
        false,
        'Keeps borrow minting scoped to your expiring allowance.',
      )
    }

    if (mode === 'borrow') {
      if (parsedCollateral > 0n) {
        pushStep(
          'approve-collateral',
          `Approve ${collSym} to Midnight`,
          snapshot.user.collateralToMidnightAllowance >= collateralToSupply,
        )
        pushStep(
          'supply-collateral',
          `Supply ${formatTokenAmount(parsedCollateral, collateralDecimals, 6)} ${collSym}`,
          collateralToSupply === 0n,
          'Deposited on your own Morpho Midnight account.',
        )
      }
      if (quote.borrowUnits > 0n) {
        pushStep(
          'authorize-ratifier',
          'Authorize shared ratifier',
          snapshot.user.ratifierAuthorized,
          'Required once per account on Midnight.',
        )
        pushStep(
          'approve-mint',
          'Approve expiring borrow budget',
          snapshot.user.mintAllowance[0] === quote.borrowUnits &&
            BigInt(snapshot.user.mintAllowance[1]) === quote.deadline,
          `Max ${formatTokenAmount(quote.borrowUnits, snapshot.noteToken.decimals)} credit units`,
        )
      } else if (snapshot.user.mintAllowance[0] > 0n) {
        pushStep('revoke-mint', 'Clear unused borrow budget', false)
      }
    }

    if (mode === 'sell' && snapshot.user.mintAllowance[0] > 0n) {
      pushStep('revoke-mint', 'Clear unused borrow budget', false)
    }

    const inputAllowance =
      mode === 'lend' ? snapshot.user.loanToRouterAllowance : snapshot.user.noteToRouterAllowance
    const inputName = mode === 'lend' ? loanSym : snapshot.noteToken.symbol
    pushStep(
      'approve-input',
      `Approve ${inputName} to router`,
      inputAllowance >= quote.maximumInput,
    )

    pushStep(
      'swap',
      mode === 'lend'
        ? `Swap ${loanSym} → ${snapshot.noteToken.symbol}`
        : mode === 'borrow'
          ? `Borrow ${loanSym}`
          : `Sell ${snapshot.noteToken.symbol} → ${loanSym}`,
      false,
    )
  }

  const canSubmit =
    isConnected &&
    !isWrongChain &&
    !!wallet &&
    !!snapshot &&
    !!quote &&
    reviewingTrade &&
    !error &&
    !quoteQuery.isFetching &&
    !(mode === 'borrow' && (recovery?.pending || recovery?.confirmed.swap))

  const refresh = () => {
    setActionError(null)
    void snapshotQuery.refetch()
    if (snapshot && address && parsedAmount > 0n && !isWrongChain && !busy && !inputError) {
      void quoteQuery.refetch()
    }
  }

  async function resolveBorrow(action: 'check' | 'end' | 'rejected', hash?: Hex) {
    if (!recoveryKey || !address || lock.current) return
    lock.current = true
    setBusy(true)
    setActionError(null)
    try {
      await withBorrowLock(recoveryKey, async () => {
        const saved = readBorrowRecovery(recoveryKey)
        if (!saved) return
        if (JSON.stringify(saved) !== JSON.stringify(recovery)) {
          throw new Error('Saved borrow progress changed. Check the latest wallet request.')
        }
        const client = getPublicClient()
        if (action === 'rejected') {
          await checkHashlessRejection(saved, address, client)
          await verifyBorrowReceipts(saved, client)
        }
        const resolved = action === 'rejected' ? saved : await reconcileBorrow(saved, address, client, hash)
        await snapshotQuery.refetch({ throwOnError: true })
        writeBorrowRecovery(recoveryKey, action === 'check' ? resolved : null)
        setStatus(action !== 'check' ? 'Saved borrow closed. Confirmed transactions remain on chain.'
          : resolved.confirmed.swap ? 'Borrow confirmed.' : 'Review the current quote to continue.')
      })
    } catch (failure) {
      setActionError(friendlyError(failure))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function execute(): Promise<void> {
    if (mode !== 'borrow') return executeTrade()
    if (!recoveryKey) return
    try {
      await withBorrowLock(recoveryKey, executeTrade)
    } catch (failure) {
      setActionError(friendlyError(failure))
    }
  }

  async function executeTrade(): Promise<void> {
    if (lock.current || !canSubmit || !wallet || !address || !snapshot || !quote) return
    lock.current = true
    setBusy(true)
    setActionError(null)
    setTxHash(undefined)
    setCompletedIds([])
    setStepHashes({})
    setReceiptModal(null)

    const executionContext = context
    const account = address
    const approvedQuote = quote
    const originalOrder = snapshot.order
    const inputAmount = parsedAmount
    const collateral = collateralToSupply
    let journal: BorrowRecovery | null = null
    const save = (record: BorrowRecovery) => {
      if (!recoveryKey) throw new Error('Wallet changed before recording borrow progress.')
      writeBorrowRecovery(recoveryKey, record)
      journal = record
    }

    const assertSameContext = () => {
      if (latestContext.current !== executionContext || getRuntimeEnvironment().scopeKey !== environment) {
        throw new Error('Wallet, network, or trade inputs changed. Review a new quote before continuing.')
      }
    }

    const runStep = async (id: string, label: string, call: ContractWriteSpec) => {
      assertSameContext()
      setActiveStepId(id)
      const beforeBlock = journal ? await publicClient.getBlockNumber({ cacheTime: 0 }) : 0n
      const receipt = await sendContractTx({
        wallet,
        account,
        label,
        call,
        onStatus: (msg) => {
          if (latestContext.current === executionContext) setStatus(msg)
        },
        onSigning: () => {
          assertSameContext()
          if (journal) {
            save({ ...journal, pending: {
              id, to: call.address, data: encodeFunctionData(call), afterBlock: String(beforeBlock),
            } })
          }
        },
        onHash: (hash) => {
          if (journal?.pending) save({ ...journal, pending: { ...journal.pending, hash } })
          if (latestContext.current === executionContext) {
            setTxHash(hash)
            setStepHashes((prev) => ({ ...prev, [id]: hash }))
          }
        },
      }).catch((failure: unknown) => {
        if (journal?.pending && (
          (!journal.pending.hash && walletRejected(failure)) || failure instanceof TransactionReplacedError
        )) save({ intent: journal.intent, confirmed: journal.confirmed })
        throw failure
      })
      if (journal) save(confirmBorrowStep(journal, receipt.transactionHash))
      assertSameContext()
      setCompletedIds((prev) => [...prev, id])
      return receipt
    }

    const reloadCheckedSnapshot = async () => {
      assertSameContext()
      const current = await loadDeskSnapshot(hookAddress, account, undefined, selectedIndex)
      if (current.marketId !== snapshot.marketId ||
          !isAddressEqual(current.collateralToken.address, snapshot.collateralToken.address)) {
        throw new Error('Market or collateral changed. Review a new quote.')
      }
      if (isAddressEqual(account, current.order.maker)) {
        throw new Error('This wallet operates the desk. Use a separate wallet to trade with it.')
      }
      if (
        current.order.data !== originalOrder.data ||
        current.order.traits !== originalOrder.traits ||
        !isAddressEqual(current.order.maker, originalOrder.maker)
      ) {
        throw new Error('The maker changed the desk strategy. Review a new quote.')
      }
      return current
    }

    const assertQuoteBounds = async (current: DeskSnapshot, pendingCollateral: bigint) => {
      const latest = await quoteDeskSwap(current, account, mode, inputAmount, slippageBps)
      if (
        mode === 'borrow'
          ? latest.amountIn > approvedQuote.maximumInput
          : latest.amountOut < approvedQuote.minimumOutput
      ) {
        throw new Error('The quote moved beyond your slippage tolerance. Review a new quote.')
      }
      let units = 0n
      if (mode === 'borrow' && approvedQuote.maximumInput > current.user.noteBalance) {
        units = await publicClient.readContract({
          address: current.noteAddress,
          abi: noteAbi,
          functionName: 'previewMintUnits',
          args: [approvedQuote.maximumInput - current.user.noteBalance],
          blockNumber: current.blockNumber,
        })
      }
      if (units > approvedQuote.borrowUnits) {
        throw new Error('Mint terms changed beyond your approved debt budget. Review a new quote.')
      }
      const newDebt = units > current.user.credit ? units - current.user.credit : 0n
      const guarded: DeskQuote = {
        ...latest,
        maximumInput: approvedQuote.maximumInput,
        borrowUnits: units,
        projectedDebt: current.user.debt + newDebt,
      }
      const invalid = validateDeskTrade(current, guarded, mode, pendingCollateral)
      if (invalid) throw new Error(invalid)
      if (current.timestamp >= approvedQuote.deadline) {
        throw new Error('Your quote deadline expired. Review a new quote.')
      }
    }

    try {
      assertFreshQuote(approvedQuote)

      if (mode === 'borrow' && recoveryKey) {
        // Re-read inside the cross-tab lock before trusting the quote the user approved.
        const saved = readBorrowRecovery(recoveryKey)
        if (JSON.stringify(saved) !== JSON.stringify(recovery) || saved?.pending || saved?.confirmed.swap) {
          throw new Error('Saved borrow progress changed. Review the latest state before continuing.')
        }
        if (saved) await verifyBorrowReceipts(saved, getPublicClient())
        journal = saved ?? {
          intent: {
            amount, collateralAmount, slippageBps, strategyHash: snapshot.strategyHash,
            marketId: snapshot.marketId, collateralIndex: snapshot.selectedCollateralIndex,
          }, confirmed: {},
        }
      }
      let current = await reloadCheckedSnapshot()
      await assertQuoteBounds(current, collateral)
      if (journal) save(journal)

      if (mode !== 'lend' && current.user.hookAuthorized) {
        await runStep('revoke-hook', 'Revoke blanket hook authority', {
          address: CONTRACTS.midnight,
          abi: midnightAbi,
          functionName: 'setIsAuthorized',
          args: [current.hookAddress, false, account],
        })
        current = await reloadCheckedSnapshot()
      }

      if (mode === 'borrow' && collateral > 0n) {
        if (current.user.collateralToMidnightAllowance < collateral) {
          await runStep('approve-collateral', `Approve ${current.collateralToken.symbol}`, {
            address: current.collateralToken.address,
            abi: erc20Abi,
            functionName: 'approve',
            args: [CONTRACTS.midnight, collateral],
          })
        }
        await runStep('supply-collateral', `Supply ${current.collateralToken.symbol} collateral`, {
          address: CONTRACTS.midnight,
          abi: midnightAbi,
          functionName: 'supplyCollateral',
          args: [current.market, BigInt(current.selectedCollateralIndex), collateral, account],
        })
        current = await reloadCheckedSnapshot()
      }

      if (mode === 'borrow' && approvedQuote.borrowUnits > 0n) {
        if (!current.user.ratifierAuthorized) {
          await runStep('authorize-ratifier', 'Authorize shared ratifier', {
            address: CONTRACTS.midnight,
            abi: midnightAbi,
            functionName: 'setIsAuthorized',
            args: [CONTRACTS.ratifier, true, account],
          })
        }
        if (current.user.mintAllowance[0] !== approvedQuote.borrowUnits ||
            BigInt(current.user.mintAllowance[1]) !== approvedQuote.deadline) {
          await runStep('approve-mint', 'Approve expiring borrow budget', {
            address: current.noteAddress,
            abi: noteAbi,
            functionName: 'approveMint',
            args: [current.hookAddress, approvedQuote.borrowUnits, Number(approvedQuote.deadline)],
          })
        }
      } else if (mode !== 'lend' && current.user.mintAllowance[0] > 0n) {
        await runStep('revoke-mint', 'Clear unused borrow budget', {
          address: current.noteAddress,
          abi: noteAbi,
          functionName: 'approveMint',
          args: [current.hookAddress, 0n, 0],
        })
      }

      const inputToken = mode === 'lend' ? current.loanToken.address : current.noteAddress
      const allowance =
        mode === 'lend' ? current.user.loanToRouterAllowance : current.user.noteToRouterAllowance
      if (allowance < approvedQuote.maximumInput) {
        await runStep('approve-input', 'Approve swap input', {
          address: inputToken,
          abi: erc20Abi,
          functionName: 'approve',
          args: [CONTRACTS.router, approvedQuote.maximumInput],
        })
      }

      current = await reloadCheckedSnapshot()
      await assertQuoteBounds(current, 0n)

      if (mode !== 'lend' && current.user.hookAuthorized) {
        throw new Error('Blanket hook authority is still active. Revoke it before continuing.')
      }
      if (mode === 'sell' && current.user.mintAllowance[0] > 0n) {
        throw new Error('Borrow budget is still enabled. Clear it before selling owned notes.')
      }

      const tokenOut = mode === 'lend' ? current.noteAddress : current.loanToken.address
      const exactIn = mode !== 'borrow'
      const threshold = exactIn ? approvedQuote.minimumOutput : approvedQuote.maximumInput
      const takerData = buildTakerTraits(exactIn, threshold, approvedQuote.deadline)

      const receipt = await runStep(
        'swap',
        mode === 'lend' ? 'Lend' : mode === 'borrow' ? 'Borrow' : 'Exit early',
        {
          address: CONTRACTS.router,
          abi: routerAbi,
          functionName: 'swap',
          args: [current.order, inputToken, tokenOut, inputAmount, takerData],
        },
      )

      let filledIn: bigint | undefined
      let filledOut: bigint | undefined

      for (const log of receipt.logs) {
        if (!isAddressEqual(log.address, CONTRACTS.router)) continue
        try {
          const { args } = decodeEventLog({
            abi: SWAP_EVENTS,
            data: log.data,
            topics: log.topics,
          })
          if (
            args.orderHash !== current.strategyHash ||
            !isAddressEqual(args.taker, account) ||
            !isAddressEqual(args.maker, current.order.maker) ||
            !isAddressEqual(args.tokenIn, inputToken) ||
            !isAddressEqual(args.tokenOut, tokenOut)
          ) {
            continue
          }
          filledIn = args.amountIn
          filledOut = args.amountOut
          break
        } catch {
          // Ignore non-Swapped events.
        }
      }

      const loanSym = current.loanToken.symbol
      const noteSym = current.noteToken.symbol
      const loanDec = current.loanToken.decimals
      const noteDec = current.noteToken.decimals

      const envLabel = getRuntimeEnvironment().mode === 'demo' ? 'Base Fork (Demo)' : CHAIN.name
      setReceiptModal({
        title:
          mode === 'lend'
            ? 'Lend complete'
            : mode === 'borrow'
              ? 'Borrow complete'
              : 'Early exit complete',
        subtitle: `Confirmed on ${envLabel} (${shortAddressLabel(current.hookAddress)}).`,
        hash: receipt.transactionHash,
        rows: filledIn === undefined || filledOut === undefined ? [{ label: 'Fill amounts', value: 'Unavailable in receipt' }] : [
          {
            label: mode === 'lend' ? 'Supplied' : 'Notes sold',
            value: `${formatTokenAmount(filledIn, mode === 'lend' ? loanDec : noteDec, 6)} ${mode === 'lend' ? loanSym : noteSym}`,
          },
          {
            label: 'Received',
            value: `${formatTokenAmount(filledOut, mode === 'lend' ? noteDec : loanDec, 6)} ${mode === 'lend' ? noteSym : loanSym}`,
          },
        ],
      })

      setStatus('Transaction confirmed. Refreshing balances.')
      setActiveStepId(null)
      await Promise.all([
        snapshotQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.all() }),
      ])
    } catch (failure) {
      if (latestContext.current === executionContext) {
        setActionError(friendlyError(failure))
        setStatus('Stopped. Confirmed setup steps stay on chain; review quote to continue.')
        setActiveStepId(null)
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const nextActionVerb = mode === 'lend' ? 'Lend' : mode === 'borrow' ? 'Borrow' : 'Sell'
  const loanSymbol = snapshot?.loanToken.symbol ?? 'USDC'
  const actionSymbol = mode === 'sell' ? (snapshot?.noteToken.symbol ?? 'mgNOTE') : loanSymbol
  const actionLabel = !isConnected
    ? 'Connect wallet'
    : isWrongChain
      ? 'Switch to Base'
      : busy
        ? 'Transaction in progress'
        : steps.some((s, i) => !s.done && i < steps.length - 1)
          ? `Prepare & ${nextActionVerb.toLowerCase()} ${actionSymbol}`
          : mode === 'lend'
            ? `Lend ${loanSymbol}`
            : mode === 'borrow'
              ? `Borrow ${loanSymbol}`
              : `Sell ${snapshot?.noteToken.symbol ?? 'mgNOTE'}`

  return {
    address,
    isConnected,
    isWrongChain,
    switchToBase: () => switchChainAsync({ chainId: CHAIN.id }),
    snapshot,
    quote,
    steps,
    recovery,
    resolveBorrow,
    collateralToSupply,
    actionLabel,
    canSubmit,
    busy,
    isLoading: snapshotQuery.isPending,
    isQuoting: quoteQuery.isFetching,
    status,
    error,
    txHash,
    execute,
    refresh,
    receiptModal,
    dismissReceipt: () => {
      setReceiptModal(null)
      setStatus('')
    },
    risk:
      snapshot && quote && reviewingTrade
        ? {
            payoutPerShare: snapshot.noteState.payout,
            projectedDebt: quote.projectedDebt,
            capacity: borrowingCapacity(snapshot, collateralToSupply),
          }
        : undefined,
  }
}

// Recheck the wall clock when execution starts, including time spent waiting for a wallet lock.
function assertFreshQuote(quote: DeskQuote) {
  if (Date.now() - quote.createdAt > QUOTE_FRESHNESS_MS) {
    throw new Error('Quote expired. Refresh before proceeding.')
  }
}

function shortAddressLabel(addr: Address) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}
