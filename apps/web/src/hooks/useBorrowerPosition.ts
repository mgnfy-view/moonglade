import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { zeroAddress, type Hex } from 'viem'
import { useActiveWallet } from './useActiveWallet'
import type { ReceiptPayload } from '../components/shared/TxReceiptModal'
import { erc20Abi, midnightAbi } from '../lib/abis'
import { CONTRACTS } from '../lib/contracts'
import { formatTokenAmount, parseAmount } from '../lib/curve'
import type { NotePositionState } from '../lib/desks'
import { friendlyError } from '../lib/errors'
import { queryKeys } from '../lib/queryKeys'
import { sendContractTx } from '../lib/tx'

export function useBorrowerPosition(state: NotePositionState | undefined) {
  const { address, wallet } = useActiveWallet()
  const queryClient = useQueryClient()

  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<Hex>()
  const [receiptModal, setReceiptModal] = useState<ReceiptPayload | null>(null)

  async function repayDebt(rawAmount: string): Promise<void> {
    if (!wallet || !address || !state || busy) return
    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      const units = parseAmount(rawAmount, state.loanToken.decimals)
      if (units <= 0n) throw new Error('Enter a repayment amount greater than zero.')
      if (units > state.user.debt) {
        throw new Error(
          `Repayment exceeds your current debt (${formatTokenAmount(state.user.debt, state.loanToken.decimals, 6)} units).`,
        )
      }
      if (state.user.loanBalance < units) {
        throw new Error(`Insufficient ${state.loanToken.symbol} balance to cover repayment.`)
      }

      if (state.user.loanToMidnightAllowance < units) {
        if (state.user.loanToMidnightAllowance > 0n) {
          await sendContractTx({
            wallet,
            account: address,
            label: `Reset ${state.loanToken.symbol} allowance`,
            call: {
              address: state.loanToken.address,
              abi: erc20Abi,
              functionName: 'approve',
              args: [CONTRACTS.midnight, 0n],
            },
            onStatus: setStatus,
            onHash: setTxHash,
          })
        }
        await sendContractTx({
          wallet,
          account: address,
          label: `Approve ${state.loanToken.symbol} to Midnight`,
          call: {
            address: state.loanToken.address,
            abi: erc20Abi,
            functionName: 'approve',
            args: [CONTRACTS.midnight, units],
          },
          onStatus: setStatus,
          onHash: setTxHash,
        })
      }

      const receipt = await sendContractTx({
        wallet,
        account: address,
        label: `Repay ${state.loanToken.symbol} debt`,
        call: {
          address: CONTRACTS.midnight,
          abi: midnightAbi,
          functionName: 'repay',
          args: [state.market, units, address, zeroAddress, '0x'],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      setReceiptModal({
        title: 'Debt repaid',
        subtitle: 'Confirmed on Morpho Midnight.',
        hash: receipt.transactionHash,
        rows: [
          {
            label: 'Debt units repaid',
            value: `${formatTokenAmount(units, state.loanToken.decimals, 6)} ${state.loanToken.symbol}`,
          },
        ],
      })
      setStatus('Repayment confirmed.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.notes.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() }),
      ])
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  async function withdrawCollateral(collateralIndex: number, rawAmount: string): Promise<void> {
    if (!wallet || !address || !state || busy) return
    const option = state.collaterals[collateralIndex]
    if (!option) return
    const posted = state.user.postedCollaterals[collateralIndex] ?? 0n

    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      const assets = parseAmount(rawAmount, option.token.decimals)
      if (assets <= 0n) throw new Error('Enter a collateral withdrawal amount greater than zero.')
      if (assets > posted) {
        throw new Error(
          `Withdrawal exceeds posted ${option.token.symbol} (${formatTokenAmount(posted, option.token.decimals, 6)}).`,
        )
      }

      const receipt = await sendContractTx({
        wallet,
        account: address,
        label: `Withdraw ${option.token.symbol} collateral`,
        call: {
          address: CONTRACTS.midnight,
          abi: midnightAbi,
          functionName: 'withdrawCollateral',
          args: [state.market, BigInt(collateralIndex), assets, address, address],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      setReceiptModal({
        title: 'Collateral withdrawn',
        subtitle: 'Released from Morpho Midnight to your wallet.',
        hash: receipt.transactionHash,
        rows: [
          {
            label: 'Withdrawn',
            value: `${formatTokenAmount(assets, option.token.decimals, 6)} ${option.token.symbol}`,
          },
        ],
      })
      setStatus('Collateral withdrawal confirmed.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.notes.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() }),
      ])
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return {
    busy,
    status,
    error,
    txHash,
    repayDebt,
    withdrawCollateral,
    receiptModal,
    dismissReceipt: () => {
      setReceiptModal(null)
      setStatus('')
    },
  }
}
