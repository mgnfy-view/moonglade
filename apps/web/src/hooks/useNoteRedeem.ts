import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  decodeEventLog,
  formatUnits,
  isAddress,
  isAddressEqual,
  parseAbi,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem'
import { useActiveWallet } from './useActiveWallet'
import type { ReceiptPayload } from '../components/shared/TxReceiptModal'
import { noteAbi } from '../lib/abis'
import { publicClient } from '../lib/client'
import { CHAIN } from '../lib/contracts'
import { formatTokenAmount, parseAmount } from '../lib/curve'
import { loadNoteRedemptionState } from '../lib/desks'
import { friendlyError } from '../lib/errors'
import { queryKeys } from '../lib/queryKeys'
import { sendContractTx } from '../lib/tx'

const REDEEM_EVENT = parseAbi([
  'event Redeemed(address indexed _caller, address indexed _receiver, uint256 _shares, uint256 _assets)',
])

export function useNoteRedeem({
  noteAddress,
  sharesInput,
  receiverInput,
  allowDustBurn = false,
}: {
  noteAddress: Address
  sharesInput: string
  receiverInput: string
  allowDustBurn?: boolean
}) {
  const { address, chainId, isConnected, wallet, switchChainAsync } = useActiveWallet()
  const queryClient = useQueryClient()

  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<Hex>()
  const [receiptModal, setReceiptModal] = useState<ReceiptPayload | null>(null)

  const isWrongChain = isConnected && chainId !== CHAIN.id

  const noteQuery = useQuery({
    queryKey: queryKeys.notes.redemption(noteAddress, address),
    queryFn: () => loadNoteRedemptionState(noteAddress, address),
    enabled: !busy && !isAddressEqual(noteAddress, zeroAddress),
    staleTime: 10_000,
    refetchInterval: 15_000,
    retry: 1,
  })

  const state = noteQuery.data
  const noteDecimals = state?.noteToken.decimals ?? 6
  const loanDecimals = state?.loanToken.decimals ?? 6

  let parsedShares = 0n
  let inputError: string | null = null
  try {
    parsedShares = state ? parseAmount(sharesInput, noteDecimals) : 0n
  } catch (err) {
    inputError = friendlyError(err)
  }

  const trimmedReceiver = receiverInput.trim()
  const receiver: Address | undefined =
    trimmedReceiver === ''
      ? address
      : isAddress(trimmedReceiver)
        ? (trimmedReceiver as Address)
        : undefined

  if (trimmedReceiver !== '' && !receiver) {
    inputError = 'Enter a valid receiver address.'
  }

  const estimatedProceeds =
    state && state.totalSupply > 0n && parsedShares > 0n
      ? (parsedShares * state.noteCredit) / state.totalSupply
      : 0n

  const isDustZero = parsedShares > 0n && estimatedProceeds === 0n

  const simulateQuery = useQuery({
    queryKey: queryKeys.notes.sim(noteAddress, address, receiver, parsedShares, state?.blockNumber),
    queryFn: async () => {
      const sim = await publicClient.simulateContract({
        address: noteAddress,
        abi: noteAbi,
        functionName: 'redeem',
        args: [parsedShares, receiver!],
        account: address!,
        blockNumber: state!.blockNumber,
      })
      return sim.result
    },
    enabled:
      !!state &&
      !!address &&
      !!receiver &&
      !isWrongChain &&
      state.isMatured &&
      parsedShares > 0n &&
      parsedShares <= state.user.noteBalance &&
      !inputError &&
      !busy,
    retry: false,
    staleTime: 10_000,
  })

  let validationError: string | null = inputError
  if (state) {
    if (!state.isMatured) {
      validationError = 'Market has not reached maturity yet. Redemption unlocks at maturity.'
    } else if (parsedShares > 0n) {
      if (parsedShares > state.user.noteBalance) {
        validationError = `Insufficient ${state.noteToken.symbol} balance.`
      } else if (isDustZero && !allowDustBurn) {
        validationError =
          'This tiny share amount rounds to 0 proceeds. Increase shares or allow dust burn.'
      } else if (simulateQuery.isError) {
        validationError = friendlyError(simulateQuery.error)
      }
    }
  }

  const withdrawableLiquidity = state?.midnightWithdrawable ?? 0n
  const liquidityShortfall = !!state?.isMatured && estimatedProceeds > withdrawableLiquidity
  if (liquidityShortfall) {
    validationError = withdrawableLiquidity === 0n
      ? 'Waiting for repayment. This market has no withdrawable liquidity.'
      : 'This amount exceeds market liquidity. Try fewer shares or wait for repayment.'
  }

  let partialShares: string | undefined
  if (state && liquidityShortfall && withdrawableLiquidity > 0n && state.noteCredit > 0n) {
    // redeem rounds down, so the first unaffordable output is liquidity + 1.
    const limit = ((withdrawableLiquidity + 1n) * state.totalSupply - 1n) / state.noteCredit
    const owned = limit < state.user.noteBalance ? limit : state.user.noteBalance
    if (owned * state.noteCredit >= state.totalSupply) partialShares = formatUnits(owned, noteDecimals)
  }

  const canRedeem =
    isConnected &&
    !isWrongChain &&
    !!wallet &&
    !!address &&
    !!receiver &&
    !!state &&
    state.isMatured &&
    parsedShares > 0n &&
    !validationError &&
    simulateQuery.isSuccess && !simulateQuery.isFetching &&
    !busy

  async function redeem(): Promise<void> {
    if (!canRedeem || !wallet || !address || !receiver || !state) return
    setBusy(true)
    setActionError(null)
    setTxHash(undefined)
    setReceiptModal(null)

    try {
      const receipt = await sendContractTx({
        wallet,
        account: address,
        label: `Redeem ${state.noteToken.symbol}`,
        call: {
          address: noteAddress,
          abi: noteAbi,
          functionName: 'redeem',
          args: [parsedShares, receiver],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      let redeemedShares: bigint | undefined
      let redeemedAssets: bigint | undefined

      for (const log of receipt.logs) {
        if (!isAddressEqual(log.address, noteAddress)) continue
        try {
          const decoded = decodeEventLog({
            abi: REDEEM_EVENT,
            data: log.data,
            topics: log.topics,
          })
          if (isAddressEqual(decoded.args._caller, address)) {
            redeemedShares = decoded.args._shares
            redeemedAssets = decoded.args._assets
            break
          }
        } catch {
          // Other events ignored.
        }
      }

      setReceiptModal({
        title: 'Redemption complete',
        subtitle: 'Matured mgNOTE burned; repaid credit withdrawn from Morpho Midnight.',
        hash: receipt.transactionHash,
        rows: [
          {
            label: 'Notes burned',
            value: `${formatTokenAmount(redeemedShares, noteDecimals, 6)} ${state.noteToken.symbol}`,
          },
          {
            label: 'Proceeds withdrawn',
            value: `${formatTokenAmount(redeemedAssets, loanDecimals, 6)} ${state.loanToken.symbol}`,
          },
          {
            label: 'Recipient',
            value: `${receiver.slice(0, 6)}…${receiver.slice(-4)}`,
          },
        ],
      })
      setStatus('Redemption confirmed.')
      await Promise.all([
        noteQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.all() }),
      ])
    } catch (err) {
      setActionError(friendlyError(err))
      setStatus('Redemption did not complete.')
    } finally {
      setBusy(false)
    }
  }

  return {
    state,
    isLoading: noteQuery.isPending,
    queryError: noteQuery.error ? friendlyError(noteQuery.error) : null,
    isConnected,
    isWrongChain,
    switchToBase: () => switchChainAsync({ chainId: CHAIN.id }),
    parsedShares,
    estimatedProceeds,
    simulatedProceeds: simulateQuery.data ?? null,
    withdrawableLiquidity,
    liquidityShortfall,
    partialShares,
    isDustZero,
    receiver,
    busy,
    status,
    error: actionError || validationError,
    txHash,
    canRedeem,
    redeem,
    refresh: () => void noteQuery.refetch(),
    receiptModal,
    dismissReceipt: () => setReceiptModal(null),
  }
}
