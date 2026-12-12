import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isAddressEqual, zeroAddress, type Address, type Hex } from 'viem'
import { useActiveWallet } from './useActiveWallet'
import type { ReceiptPayload } from '../components/shared/TxReceiptModal'
import { aquaAbi, erc20Abi, hookAbi, midnightAbi, noteAbi } from '../lib/abis'
import { publicClient } from '../lib/client'
import { CHAIN, CONTRACTS } from '../lib/contracts'
import {
  formatTokenAmount,
  parseAmount,
} from '../lib/curve'
import { discoverAllDesks, loadDeskSnapshot } from '../lib/desks'
import { friendlyError } from '../lib/errors'
import { queryKeys } from '../lib/queryKeys'
import { sendContractTx } from '../lib/tx'
import { executeReconfiguration } from '../features/maker/executeReconfiguration'
import {
  readReconfiguration, reconfigurationKey, saveReconfiguration, useReconfiguration,
  withReconfigurationLock, type ReconfigureInputs,
} from '../features/maker/reconfiguration'

export type { ReconfigureInputs } from '../features/maker/reconfiguration'

const MAX_TICK = 6744n

export function useMakerDeskOps(hookAddress: Address) {
  const { address, chainId, isConnected, wallet, switchChainAsync } = useActiveWallet()
  const queryClient = useQueryClient()

  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<Hex>()
  const [receiptModal, setReceiptModal] = useState<ReceiptPayload | null>(null)

  const recoveryKey = address ? reconfigurationKey(hookAddress, address) : undefined
  const reconfiguration = useReconfiguration(recoveryKey)

  const isWrongChain = isConnected && chainId !== CHAIN.id

  const deskQuery = useQuery({
    queryKey: queryKeys.desks.detail(hookAddress, address),
    queryFn: () => loadDeskSnapshot(hookAddress, address),
    enabled: !busy,
    staleTime: 8_000,
    refetchInterval: 15_000,
    retry: 1,
  })

  const siblingQuery = useQuery({
    queryKey: queryKeys.desks.all(),
    queryFn: discoverAllDesks,
    staleTime: 15_000,
  })

  const snap = deskQuery.data
  const siblingDesks =
    snap && siblingQuery.data
      ? siblingQuery.data.desks.filter(
          (d) =>
            !isAddressEqual(d.hookAddress, snap.hookAddress) &&
            isAddressEqual(d.maker, snap.maker) &&
            d.marketId === snap.marketId,
        )
      : []

  const isMakerOwner = !!(address && snap && isAddressEqual(address, snap.maker))

  const refreshAll = async () => {
    await Promise.all([
      deskQuery.refetch(),
      queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.all() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.notes.all() }),
    ])
  }

  async function pauseAndDock(): Promise<void> {
    if (!wallet || !address || !snap || !isMakerOwner || busy) return
    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      let lastHash: Hex | undefined
      if (snap.desk.active) {
        const res = await sendContractTx({
          wallet,
          account: address,
          label: 'Deactivate desk hook',
          call: { address: hookAddress, abi: hookAbi, functionName: 'deactivate' },
          onStatus: setStatus,
          onHash: setTxHash,
        })
        lastHash = res.transactionHash
      }

      if (snap.desk.registered) {
        const res = await sendContractTx({
          wallet,
          account: address,
          label: 'Dock strategy on Aqua',
          call: {
            address: CONTRACTS.aqua,
            abi: aquaAbi,
            functionName: 'dock',
            args: [CONTRACTS.router, snap.strategyHash, [snap.loanToken.address, snap.noteAddress]],
          },
          onStatus: setStatus,
          onHash: setTxHash,
        })
        lastHash = res.transactionHash
      }

      if (lastHash) {
        setReceiptModal({
          title: 'Desk paused & docked',
          subtitle: 'Hook callbacks stopped and Aqua virtual allocations cleared.',
          hash: lastHash,
        })
      }
      setStatus('Desk paused and docked.')
      await refreshAll()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  async function reconfigureAndShip(inputs: ReconfigureInputs): Promise<void> {
    if (!wallet || !address || !snap || !isMakerOwner || busy || isWrongChain || !recoveryKey) return
    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      await withReconfigurationLock(recoveryKey, async () => {
        const result = await executeReconfiguration({ wallet, address, snap, inputs, recoveryKey, setStatus, setTxHash })
        if (result.hash) {
          setReceiptModal({
            title: 'Strategy updated & live',
            subtitle: 'Hook reconfigured and registered on 1inch Aqua.',
            hash: result.hash,
            rows: [
              { label: 'New strategy hash', value: result.live.strategyHash },
              { label: 'Fee', value: `${(Number(result.inputs.feeBps) / 100).toFixed(2)}%` },
              { label: 'Budgets', value: `${result.inputs.virtualLoan} ${snap.loanToken.symbol} / ${result.inputs.virtualNote} ${snap.noteToken.symbol}` },
            ],
          })
        }
        setStatus('Reconfiguration confirmed on the hook and Aqua.')
      })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
      await refreshAll()
    }
  }

  async function editSavedReconfiguration(action: 'discard' | 'wallet-cancelled') {
    if (!recoveryKey || busy) return
    const edit = () => {
      const draft = readReconfiguration(recoveryKey)
      if (!draft) return
      if (Object.values(draft.attempts).some(attempt => attempt.status === 'pending')) {
        throw new Error('Check the pending transaction before changing this update.')
      }
      if (action === 'wallet-cancelled' && draft.signing) {
        delete draft.signing
        saveReconfiguration(recoveryKey, draft)
        setStatus('Wallet cancellation recorded. Resume to check the desk.')
      } else if (action === 'discard' && !draft.signing) {
        saveReconfiguration(recoveryKey, null)
        setStatus('Saved update discarded. Confirmed actions remain on chain.')
      }
      setError(null)
    }
    try {
      await withReconfigurationLock(recoveryKey, edit)
    } catch (err) { setError(friendlyError(err)) }
  }

  async function burnNotesToCancelDebt(rawShares: string): Promise<void> {
    if (!wallet || !address || !snap || !isMakerOwner || busy) return
    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      const shares = parseAmount(rawShares, snap.noteToken.decimals)
      if (shares <= 0n) throw new Error('Enter nonzero shares to burn.')
      if (shares > snap.budgets.makerWalletNotes) {
        throw new Error(`Insufficient ${snap.noteToken.symbol} inventory in maker wallet.`)
      }

      const [units, feeCost] = await publicClient.readContract({
        address: snap.noteAddress,
        abi: noteAbi,
        functionName: 'previewBurn',
        args: [shares],
      })

      const maxCost = (feeCost * 110n + 99n) / 100n
      if (!snap.makerPosition.allowances.ratifierAuthorized) {
        await sendContractTx({
          wallet,
          account: address,
          label: 'Authorize shared ratifier on Midnight',
          call: {
            address: CONTRACTS.midnight,
            abi: midnightAbi,
            functionName: 'setIsAuthorized',
            args: [CONTRACTS.ratifier, true, address],
          },
          onStatus: setStatus,
          onHash: setTxHash,
        })
      }

      const midnightAllowance = await publicClient.readContract({
        address: snap.loanToken.address,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [address, CONTRACTS.midnight],
      })
      if (midnightAllowance < units) {
        if (midnightAllowance > 0n) {
          await sendContractTx({
            wallet,
            account: address,
            label: `Reset ${snap.loanToken.symbol} Midnight allowance`,
            call: {
              address: snap.loanToken.address,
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
          label: `Approve ${snap.loanToken.symbol} for burn settlement`,
          call: {
            address: snap.loanToken.address,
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
        label: `Burn ${snap.noteToken.symbol} to cancel Midnight debt`,
        call: {
          address: snap.noteAddress,
          abi: noteAbi,
          functionName: 'burnToRepay',
          args: [shares, maxCost, address, MAX_TICK],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      setReceiptModal({
        title: 'Notes burned & debt cancelled',
        subtitle: 'Shared Midnight debt reduced via note.burnToRepay().',
        hash: receipt.transactionHash,
        rows: [
          {
            label: 'Burned shares',
            value: `${formatTokenAmount(shares, snap.noteToken.decimals, 6)} ${snap.noteToken.symbol}`,
          },
          {
            label: 'Debt units cancelled',
            value: `${formatTokenAmount(units, snap.loanToken.decimals, 6)} ${snap.loanToken.symbol}`,
          },
        ],
      })
      await refreshAll()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  async function repaySharedDebt(rawUnits: string): Promise<void> {
    if (!wallet || !address || !snap || !isMakerOwner || busy) return
    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      const units = parseAmount(rawUnits, snap.loanToken.decimals)
      if (units <= 0n) throw new Error('Enter a nonzero debt repayment amount.')
      if (units > snap.makerPosition.debt) {
        throw new Error('Repayment exceeds current shared Midnight debt.')
      }

      const allowance = await publicClient.readContract({
        address: snap.loanToken.address,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [address, CONTRACTS.midnight],
      })

      if (allowance < units) {
        if (allowance > 0n) {
          await sendContractTx({
            wallet,
            account: address,
            label: `Reset ${snap.loanToken.symbol} allowance`,
            call: {
              address: snap.loanToken.address,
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
          label: `Approve ${snap.loanToken.symbol} to Midnight`,
          call: {
            address: snap.loanToken.address,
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
        label: 'Repay shared Midnight debt',
        call: {
          address: CONTRACTS.midnight,
          abi: midnightAbi,
          functionName: 'repay',
          args: [snap.market, units, address, zeroAddress, '0x'],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      setReceiptModal({
        title: 'Shared debt repaid',
        subtitle: 'Confirmed on Morpho Midnight.',
        hash: receipt.transactionHash,
        rows: [
          {
            label: 'Repaid debt units',
            value: `${formatTokenAmount(units, snap.loanToken.decimals, 6)} ${snap.loanToken.symbol}`,
          },
        ],
      })
      await refreshAll()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  async function withdrawSharedCollateral(collIdx: number, rawAmount: string): Promise<void> {
    if (!wallet || !address || !snap || !isMakerOwner || busy) return
    const opt = snap.collateralOptions[collIdx]
    if (!opt) return
    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      const assets = parseAmount(rawAmount, opt.token.decimals)
      if (assets <= 0n) throw new Error('Enter a nonzero collateral amount.')

      const receipt = await sendContractTx({
        wallet,
        account: address,
        label: `Withdraw ${opt.token.symbol} collateral`,
        call: {
          address: CONTRACTS.midnight,
          abi: midnightAbi,
          functionName: 'withdrawCollateral',
          args: [snap.market, BigInt(collIdx), assets, address, address],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      setReceiptModal({
        title: 'Collateral withdrawn',
        subtitle: 'Released from your shared Morpho Midnight position.',
        hash: receipt.transactionHash,
        rows: [
          {
            label: 'Withdrawn',
            value: `${formatTokenAmount(assets, opt.token.decimals, 6)} ${opt.token.symbol}`,
          },
        ],
      })
      await refreshAll()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return {
    snap,
    siblingDesks,
    history: siblingQuery.data?.history,
    isLoading: deskQuery.isPending,
    queryError: deskQuery.error ? friendlyError(deskQuery.error) : null,
    isConnected,
    isWrongChain,
    isMakerOwner,
    switchToBase: () => switchChainAsync({ chainId: CHAIN.id }),
    busy,
    status,
    error,
    txHash,
    receiptModal,
    dismissReceipt: () => setReceiptModal(null),
    refreshAll,
    pauseAndDock,
    reconfigureAndShip,
    reconfiguration,
    editSavedReconfiguration,
    burnNotesToCancelDebt,
    repaySharedDebt,
    withdrawSharedCollateral,
  }
}
