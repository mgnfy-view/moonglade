import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isAddressEqual, parseUnits, zeroAddress, type Address, type Hex } from 'viem'
import { useActiveWallet } from './useActiveWallet'
import type { ReceiptPayload } from '../components/shared/TxReceiptModal'
import { aquaAbi, erc20Abi, hookAbi, midnightAbi, noteAbi } from '../lib/abis'
import { publicClient } from '../lib/client'
import { CHAIN, CONTRACTS, MAX_UINT128 } from '../lib/contracts'
import {
  computeOrderHash,
  encodeSwapOrder,
  encodeYieldSpaceParams,
  formatTokenAmount,
  parseAmount,
} from '../lib/curve'
import { discoverAllDesks, loadDeskSnapshot } from '../lib/desks'
import { friendlyError } from '../lib/errors'
import { queryKeys } from '../lib/queryKeys'
import { sendContractTx } from '../lib/tx'

const MAX_TICK = 6744n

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

export function useMakerDeskOps(hookAddress: Address) {
  const { address, chainId, isConnected, wallet, switchChainAsync } = useActiveWallet()
  const queryClient = useQueryClient()

  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<Hex>()
  const [receiptModal, setReceiptModal] = useState<ReceiptPayload | null>(null)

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
    if (!wallet || !address || !snap || !isMakerOwner || busy) return
    setBusy(true)
    setError(null)
    setStatus('')
    setTxHash(undefined)

    try {
      const loanDec = snap.loanToken.decimals
      const collOpt = snap.collateralOptions[inputs.collateralIndex] ?? snap.collateralOptions[0]
      const collDec = collOpt.token.decimals

      const sensWad = parseAmount(inputs.sensitivity, 18)
      const floorWad = parseUnits((Number(inputs.rateFloorPct) / 100).toFixed(6), 18)
      const feeNum = Number(inputs.feeBps)
      const pricingData = encodeYieldSpaceParams({
        sensitivity: sensWad,
        rateFloor: floorWad,
        feeBps: feeNum,
      })

      const vLoan = parseAmount(inputs.virtualLoan, loanDec)
      const vNote = parseAmount(inputs.virtualNote, loanDec)
      if (vLoan <= 0n || vNote <= 0n) {
        throw new Error('Virtual loan and note budgets must exceed zero.')
      }

      const dMax = parseAmount(inputs.maxDebt, loanDec)
      const cMax = parseAmount(inputs.maxCollateral, collDec)
      const frontMax = parseAmount(inputs.maxMintFront, loanDec)
      const burnMax = parseAmount(inputs.maxBurnCost, loanDec)
      const utilNum = Number(inputs.targetUtilizationPct)
      if (!Number.isFinite(utilNum) || utilNum <= 0 || utilNum >= 100) {
        throw new Error('Target utilization must be strictly between 0% and 100%.')
      }
      if (dMax > MAX_UINT128 || cMax > MAX_UINT128) {
        throw new Error('maxDebt and maxCollateral must fit inside uint128.')
      }

      const riskConfig = {
        maxDebt: dMax,
        maxMintFront: frontMax,
        maxBurnCost: burnMax,
        collateralIndex: BigInt(inputs.collateralIndex),
        targetUtilization: parseUnits((utilNum / 100).toFixed(6), 18),
        maxCollateral: cMax,
        autoBurn: inputs.autoBurn,
      }

      // 1. Deactivate if currently active
      if (snap.desk.active) {
        await sendContractTx({
          wallet,
          account: address,
          label: 'Deactivate current strategy',
          call: { address: hookAddress, abi: hookAbi, functionName: 'deactivate' },
          onStatus: setStatus,
          onHash: setTxHash,
        })
      }

      // 2. Dock if currently registered on Aqua
      if (snap.desk.registered) {
        await sendContractTx({
          wallet,
          account: address,
          label: 'Dock old strategy on Aqua',
          call: {
            address: CONTRACTS.aqua,
            abi: aquaAbi,
            functionName: 'dock',
            args: [CONTRACTS.router, snap.strategyHash, [snap.loanToken.address, snap.noteAddress]],
          },
          onStatus: setStatus,
          onHash: setTxHash,
        })
      }

      // 3. Configure revised strategy
      await sendContractTx({
        wallet,
        account: address,
        label: 'Configure updated curve & risk caps',
        call: {
          address: hookAddress,
          abi: hookAbi,
          functionName: 'configure',
          args: [
            { note: snap.noteAddress, curve: CONTRACTS.yieldSpace, data: pricingData },
            riskConfig,
          ],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      // 4. Read canonical order & hash from hook, then ship on Aqua
      const [freshOrder, freshHash] = await Promise.all([
        publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'order' }),
        publicClient.readContract({
          address: hookAddress,
          abi: hookAbi,
          functionName: 'strategyHash',
        }),
      ])
      if (computeOrderHash(freshOrder) !== freshHash) {
        throw new Error('Order hash mismatch after configure().')
      }

      const shipReceipt = await sendContractTx({
        wallet,
        account: address,
        label: 'Ship updated strategy on Aqua',
        call: {
          address: CONTRACTS.aqua,
          abi: aquaAbi,
          functionName: 'ship',
          args: [
            CONTRACTS.router,
            encodeSwapOrder(freshOrder),
            [snap.loanToken.address, snap.noteAddress],
            [vLoan, vNote],
          ],
        },
        onStatus: setStatus,
        onHash: setTxHash,
      })

      setReceiptModal({
        title: 'Strategy updated & live',
        subtitle: 'Hook reconfigured and re-shipped on 1inch Aqua.',
        hash: shipReceipt.transactionHash,
        rows: [
          { label: 'New strategy hash', value: `${freshHash.slice(0, 10)}…` },
          { label: 'Fee', value: `${(feeNum / 100).toFixed(2)}%` },
          {
            label: 'Budgets',
            value: `${formatTokenAmount(vLoan, loanDec)} ${snap.loanToken.symbol} / ${formatTokenAmount(vNote, snap.noteToken.decimals)} ${snap.noteToken.symbol}`,
          },
        ],
      })
      setStatus('Reconfiguration confirmed.')
      await refreshAll()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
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
    burnNotesToCancelDebt,
    repaySharedDebt,
    withdrawSharedCollateral,
  }
}
