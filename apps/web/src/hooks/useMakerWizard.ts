import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  decodeEventLog,
  encodeDeployData,
  isAddress,
  isAddressEqual,
  parseAbi,
  parseUnits,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem'
import { useActiveWallet } from './useActiveWallet'
import { ensureDemoGas, getActiveKnownMarkets } from '../lib/environment'
import { useEnvironment } from '../theme/EnvironmentProvider'
import type { ReceiptPayload } from '../components/shared/TxReceiptModal'
import {
  aquaAbi,
  curveAbi,
  erc20Abi,
  hookAbi,
  midnightAbi,
  noteAbi,
  noteFactoryAbi,
} from '../lib/abis'
import { MOONGLADE_DESK_HOOK_ARTIFACT } from '../lib/artifacts/moongladeDeskHook'
import { publicClient } from '../lib/client'
import { CHAIN, CONTRACTS, MARKET_ID, MAX_UINT128, MAX_UINT256, WAD } from '../lib/contracts'
import {
  computeOrderHash,
  encodeSwapOrder,
  encodeYieldSpaceParams,
  formatTokenAmount,
  parseAmount,
} from '../lib/curve'
import {
  deleteWizardDraft,
  getWizardDrafts,
  loadDeskSnapshot,
  loadMidnightMarket,
  registerKnownDeskAddress,
  registerKnownNoteAddress,
  saveWizardDraft,
  type MakerWizardDraft,
} from '../lib/desks'
import { friendlyError } from '../lib/errors'
import { queryKeys } from '../lib/queryKeys'
import { assertConnectedWallet, sendContractTx, type TxStepItem } from '../lib/tx'

const FACTORY_EVENTS = parseAbi([
  'event MoongladeNoteCreated(bytes32 indexed _marketId, address indexed _wrapper)',
])

export function useMakerWizard(initialDraftId?: string) {
  const { address, chainId, isConnected, wallet, switchChainAsync } = useActiveWallet()
  const { mode: envMode } = useEnvironment()
  const queryClient = useQueryClient()

  const initialDraft = useMemo(() => {
    const all = getWizardDrafts()
    if (initialDraftId) return all.find((d) => d.id === initialDraftId)
    return undefined
  }, [initialDraftId])

  const [draftId] = useState(
    () => initialDraft?.id ?? `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  )
  const [step, setStep] = useState<number>(initialDraft?.hookAddress ? 5 : 1)
  const [marketId, setMarketId] = useState<string>(
    initialDraft?.marketId ?? getActiveKnownMarkets()[0]?.marketId ?? MARKET_ID,
  )
  const [noteAddress, setNoteAddress] = useState<Address | undefined>(initialDraft?.noteAddress)
  const [storedHookAddress, setHookAddress] = useState<Address | undefined>(initialDraft?.hookAddress)

  // Step 2: Curve & Virtual Budgets
  const [sensitivity, setSensitivity] = useState(initialDraft?.sensitivity ?? '0.5')
  const [rateFloorPct, setRateFloorPct] = useState(initialDraft?.rateFloorPct ?? '0.5')
  const [feeBps, setFeeBps] = useState(initialDraft?.feeBps ?? '10')
  const [virtualLoan, setVirtualLoan] = useState(initialDraft?.virtualLoan ?? '100')
  const [virtualNote, setVirtualNote] = useState(initialDraft?.virtualNote ?? '110')

  // Step 3: Risk Caps & Bounded Allowances
  const [collateralIndex, setCollateralIndex] = useState<number>(initialDraft?.collateralIndex ?? 0)
  const [maxDebt, setMaxDebt] = useState(initialDraft?.maxDebt ?? '100')
  const [maxCollateral, setMaxCollateral] = useState(initialDraft?.maxCollateral ?? '1')
  const [targetUtilizationPct, setTargetUtilizationPct] = useState(
    initialDraft?.targetUtilizationPct ?? '80',
  )
  const [maxMintFront, setMaxMintFront] = useState(initialDraft?.maxMintFront ?? '100')
  const [maxBurnCost, setMaxBurnCost] = useState(initialDraft?.maxBurnCost ?? '5')
  const [autoBurn, setAutoBurn] = useState<boolean>(initialDraft?.autoBurn ?? true)
  const [useUnlimitedAllowances, setUseUnlimitedAllowances] = useState(false)
  const [txHashes, setTxHashes] = useState<Record<string, Hex>>(initialDraft?.txHashes ?? {})

  const [busy, setBusy] = useState(false)
  const [activeOp, setActiveOp] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [receiptModal, setReceiptModal] = useState<ReceiptPayload | null>(null)

  const isWrongChain = isConnected && chainId !== CHAIN.id
  const validMarketId = /^0x[0-9a-fA-F]{64}$/.test(marketId.trim())
    ? (marketId.trim() as Hex)
    : undefined

  const finished = useRef(false)
  const deployTxHash = txHashes.deployHook
  const recovery = useQuery({
    queryKey: ['recover-deployment', envMode, CHAIN.id, deployTxHash],
    enabled: Boolean(deployTxHash && !storedHookAddress && !busy),
    queryFn: () => publicClient.waitForTransactionReceipt({ hash: deployTxHash! }),
    retry: false,
  })
  const recoveredHook =
    recovery.data?.status === 'success' && recovery.data.contractAddress
      ? recovery.data.contractAddress
      : undefined
  const hookAddress = storedHookAddress ?? recoveredHook
  const pendingDeployment = Boolean(
    deployTxHash &&
      !hookAddress &&
      !(recovery.data && (recovery.data.status !== 'success' || !recovery.data.contractAddress)),
  )
  useEffect(() => {
    if (recoveredHook) {
      registerKnownDeskAddress(recoveredHook)
    }
  }, [recoveredHook])

  // Persist public-only draft fields cleanly (never secrets)
  useEffect(() => {
    if (!validMarketId || finished.current) return
    const draft: MakerWizardDraft = {
      id: draftId,
      marketId: validMarketId,
      noteAddress,
      hookAddress,
      sensitivity,
      rateFloorPct,
      feeBps,
      virtualLoan,
      virtualNote,
      collateralIndex,
      maxDebt,
      maxCollateral,
      targetUtilizationPct,
      maxMintFront,
      maxBurnCost,
      autoBurn,
      txHashes,
      updatedAt: Date.now(),
    }
    saveWizardDraft(draft)
  }, [
    draftId,
    validMarketId,
    noteAddress,
    hookAddress,
    sensitivity,
    rateFloorPct,
    feeBps,
    virtualLoan,
    virtualNote,
    collateralIndex,
    maxDebt,
    maxCollateral,
    targetUtilizationPct,
    maxMintFront,
    maxBurnCost,
    autoBurn,
    txHashes,
  ])

  const marketQuery = useQuery({
    queryKey: queryKeys.wizard.market(validMarketId),
    queryFn: () => loadMidnightMarket(validMarketId!),
    enabled: !!validMarketId,
    staleTime: 15_000,
    retry: false,
  })

  const marketInfo = marketQuery.data
  const resolvedNote = marketInfo?.existingNote ?? undefined

  const loanDecimals = marketInfo?.loanToken.decimals ?? 6
  const selectedCollateral =
    marketInfo?.collaterals[collateralIndex] ?? marketInfo?.collaterals[0]
  const collDecimals = selectedCollateral?.token.decimals ?? 18

  const hookQuery = useQuery({
    queryKey: queryKeys.wizard.hook(hookAddress, address),
    queryFn: () => loadDeskSnapshot(hookAddress!, address),
    enabled: !!hookAddress && isAddress(hookAddress) && !busy,
    staleTime: 5_000,
    refetchInterval: 12_000,
    retry: 1,
  })

  // Parse curve & budget parameters cleanly
  const parsedCurve = useMemo(() => {
    try {
      const sensWad = parseAmount(sensitivity, 18)
      const floorPctNum = Number(rateFloorPct)
      if (!Number.isFinite(floorPctNum) || floorPctNum < 0) {
        return { error: 'Rate floor percentage must be 0 or greater.' as string }
      }
      const floorWad = parseUnits((floorPctNum / 100).toFixed(6), 18)
      const feeNum = Number(feeBps)
      if (!Number.isInteger(feeNum) || feeNum < 0 || feeNum >= 10_000) {
        return { error: 'Fee bps must be an integer between 0 and 9,999.' as string }
      }
      const data = encodeYieldSpaceParams({
        sensitivity: sensWad,
        rateFloor: floorWad,
        feeBps: feeNum,
      })
      const vLoan = parseAmount(virtualLoan, loanDecimals)
      const vNote = parseAmount(virtualNote, loanDecimals)
      if (vLoan <= 0n || vNote <= 0n) {
        return { error: 'Both virtual loan and virtual note budgets must exceed zero.' as string }
      }
      return { sensWad, floorWad, feeNum, data, vLoan, vNote, error: null as string | null }
    } catch (err) {
      return { error: friendlyError(err) }
    }
  }, [sensitivity, rateFloorPct, feeBps, virtualLoan, virtualNote, loanDecimals])

  const parsedRisk = useMemo(() => {
    try {
      const dMax = parseAmount(maxDebt, loanDecimals)
      const cMax = parseAmount(maxCollateral, collDecimals)
      const frontMax = parseAmount(maxMintFront, loanDecimals)
      const burnMax = parseAmount(maxBurnCost, loanDecimals)
      const utilNum = Number(targetUtilizationPct)
      if (!Number.isFinite(utilNum) || utilNum <= 0 || utilNum >= 100) {
        return { error: 'Target utilization must be strictly between 0% and 100%.' as string }
      }
      if (dMax > MAX_UINT128 || cMax > MAX_UINT128) {
        return { error: 'maxDebt and maxCollateral must fit in uint128.' as string }
      }
      const utilWad = parseUnits((utilNum / 100).toFixed(6), 18)
      return {
        riskConfig: {
          maxDebt: dMax,
          maxMintFront: frontMax,
          maxBurnCost: burnMax,
          collateralIndex: BigInt(collateralIndex),
          targetUtilization: utilWad,
          maxCollateral: cMax,
          autoBurn,
        },
        error: null as string | null,
      }
    } catch (err) {
      return { error: friendlyError(err) }
    }
  }, [
    maxDebt,
    maxCollateral,
    maxMintFront,
    maxBurnCost,
    targetUtilizationPct,
    collateralIndex,
    autoBurn,
    loanDecimals,
    collDecimals,
  ])

  // YieldSpace only reads decimals from this address. A new mgNOTE inherits
  // the loan token's precision and starts at par. Never use this fallback for writes.
  const previewToken = resolvedNote ?? marketInfo?.loanToken.address
  const previewQuery = useQuery({
    queryKey: queryKeys.wizard.preview(
      previewToken,
      parsedCurve.data,
      parsedCurve.vLoan,
      parsedCurve.vNote,
      marketInfo?.market.maturity,
      marketInfo?.timestamp,
    ),
    queryFn: async () => {
      let payout = WAD
      if (resolvedNote) {
        const supply = await publicClient.readContract({
          address: resolvedNote, abi: noteAbi, functionName: 'totalSupply',
        })
        if (supply > 0n) {
          payout = await publicClient.readContract({
            address: resolvedNote, abi: noteAbi, functionName: 'payoutPerShare',
          })
        }
      }
      const timeLeft =
        marketInfo!.market.maturity > marketInfo!.timestamp
          ? marketInfo!.market.maturity - marketInfo!.timestamp
          : 0n
      const state = {
        note: previewToken!,
        cashBalance: parsedCurve.vLoan!,
        noteBalance: parsedCurve.vNote!,
        timeLeft,
        payout,
      }
      const [annualRate, mPrice] = await Promise.all([
        publicClient.readContract({
          address: CONTRACTS.yieldSpace,
          abi: curveAbi,
          functionName: 'rate',
          args: [state, parsedCurve.data!],
        }),
        publicClient.readContract({
          address: CONTRACTS.yieldSpace,
          abi: curveAbi,
          functionName: 'marginalPrice',
          args: [state, parsedCurve.data!],
        }),
      ])
      return { annualRate, marginalPrice: mPrice }
    },
    enabled:
      !!previewToken &&
      !!marketInfo?.eligible &&
      !parsedCurve.error &&
      !!parsedCurve.data &&
      !!parsedCurve.vLoan &&
      !!parsedCurve.vNote,
    retry: false,
    staleTime: 10_000,
  })

  async function createCanonicalNote(): Promise<void> {
    if (!wallet || !address || !marketInfo?.eligible || resolvedNote || busy) return
    setBusy(true)
    setActiveOp('create-note')
    setError(null)
    try {
      if (envMode === 'demo') await ensureDemoGas(wallet, address)
      const receipt = await sendContractTx({
        wallet,
        account: address,
        label: 'Deploy canonical mgNOTE',
        call: {
          address: CONTRACTS.factory,
          abi: noteFactoryAbi,
          functionName: 'create',
          args: [marketInfo.market],
        },
        onStatus: setStatus,
        onHash: (h) => setTxHashes((prev) => ({ ...prev, noteCreate: h })),
      })

      let deployedNote: Address | undefined
      for (const log of receipt.logs) {
        if (!isAddressEqual(log.address, CONTRACTS.factory)) continue
        try {
          const decoded = decodeEventLog({
            abi: FACTORY_EVENTS,
            data: log.data,
            topics: log.topics,
          })
          deployedNote = decoded.args._wrapper
          break
        } catch {
          // Ignore non-matching events.
        }
      }

      if (!deployedNote) {
        deployedNote = await publicClient.readContract({
          address: CONTRACTS.factory,
          abi: noteFactoryAbi,
          functionName: 'notes',
          args: [marketInfo.marketId],
        })
      }

      if (deployedNote && deployedNote !== zeroAddress) {
        setNoteAddress(deployedNote)
        registerKnownNoteAddress(deployedNote)
      }
      await marketQuery.refetch()
      setStatus('Canonical mgNOTE deployed. Your desk is ready to deploy.')
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
      setActiveOp(null)
    }
  }

  async function deployDeskHook(): Promise<void> {
    if (!wallet || !address || !resolvedNote || !marketInfo?.eligible || pendingDeployment || busy) return
    setBusy(true)
    setActiveOp('deploy-hook')
    setError(null)
    try {
      await assertConnectedWallet(wallet, address)
      if (envMode === 'demo') await ensureDemoGas(wallet, address)
      setStatus('Estimating gas for MoongladeDeskHook deployment…')

      const deployData = encodeDeployData({
        abi: MOONGLADE_DESK_HOOK_ARTIFACT.constructorAbi,
        bytecode: MOONGLADE_DESK_HOOK_ARTIFACT.bytecode,
        args: [address, resolvedNote, CONTRACTS.router],
      })
      const estimatedGas = await publicClient.estimateGas({
        account: address,
        data: deployData,
      })
      const gas = (estimatedGas * 130n + 99n) / 100n

      setStatus('Confirm MoongladeDeskHook deployment in wallet…')

      await assertConnectedWallet(wallet, address)
      const hash = await wallet.deployContract({
        abi: MOONGLADE_DESK_HOOK_ARTIFACT.constructorAbi,
        bytecode: MOONGLADE_DESK_HOOK_ARTIFACT.bytecode,
        args: [address, resolvedNote, CONTRACTS.router],
        account: wallet.account ?? address,
        chain: CHAIN,
        gas,
      })
      setTxHashes((prev) => ({ ...prev, deployHook: hash }))
      setStatus('Waiting for MoongladeDeskHook deployment confirmation…')

      const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 })
      if (receipt.status !== 'success' || !receipt.contractAddress) {
        throw new Error('Hook deployment did not return a contract address.')
      }

      const deployedHook = receipt.contractAddress
      setHookAddress(deployedHook)
      registerKnownDeskAddress(deployedHook)
      setStep(5)
      setStatus(`Hook deployed at ${deployedHook}. Ready to authorize & ship.`)
      await hookQuery.refetch()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
      setActiveOp(null)
    }
  }

  // Compute bounded allowance targets matching risk limits & virtual budgets
  const allowanceTargets = useMemo(() => {
    if (useUnlimitedAllowances) {
      return {
        aquaLoan: MAX_UINT256,
        aquaNote: MAX_UINT256,
        hookLoan: MAX_UINT256,
        hookNote: MAX_UINT256,
        hookCollateral: MAX_UINT256,
      }
    }
    const vLoan = parsedCurve.vLoan ?? 0n
    const vNote = parsedCurve.vNote ?? 0n
    const dMax = parsedRisk.riskConfig?.maxDebt ?? 0n
    const fMax = parsedRisk.riskConfig?.maxMintFront ?? 0n
    const cMax = parsedRisk.riskConfig?.maxCollateral ?? 0n
    return {
      aquaLoan: vLoan * 2n > 0n ? vLoan * 2n : 1n,
      aquaNote: vNote * 2n > 0n ? vNote * 2n : 1n,
      hookLoan: fMax + dMax + vLoan > 0n ? fMax + dMax + vLoan : 1n,
      hookNote: dMax + vNote > 0n ? dMax + vNote : 1n,
      hookCollateral: cMax > 0n ? cMax : 1n,
    }
  }, [useUnlimitedAllowances, parsedCurve, parsedRisk])

  const snap = hookQuery.data

  const setupChecklist: TxStepItem[] = useMemo(() => {
    if (!hookAddress || !snap || !parsedCurve.data || !parsedRisk.riskConfig) return []
    const a = snap.makerPosition.allowances
    return [
      {
        id: 'auth-hook',
        label: 'Authorize desk hook on Morpho Midnight',
        detail: `Allows ${snap.hookAddress.slice(0, 8)}… to manage maker debt & collateral`,
        done: a.hookAuthorized,
        active: activeOp === 'auth-hook',
        txHash: txHashes['auth-hook'],
      },
      {
        id: 'auth-ratifier',
        label: 'Authorize shared ratifier on Midnight',
        detail: `Grants ${CONTRACTS.ratifier.slice(0, 8)}… native offer ratification`,
        done: a.ratifierAuthorized,
        active: activeOp === 'auth-ratifier',
        txHash: txHashes['auth-ratifier'],
      },
      {
        id: 'allow-aqua-loan',
        label: `Approve ${snap.loanToken.symbol} allowance to Aqua`,
        done: a.aquaLoanAllowance >= allowanceTargets.aquaLoan,
        active: activeOp === 'allow-aqua-loan',
        txHash: txHashes['allow-aqua-loan'],
      },
      {
        id: 'allow-aqua-note',
        label: `Approve ${snap.noteToken.symbol} allowance to Aqua`,
        done: a.aquaNoteAllowance >= allowanceTargets.aquaNote,
        active: activeOp === 'allow-aqua-note',
        txHash: txHashes['allow-aqua-note'],
      },
      {
        id: 'allow-hook-loan',
        label: `Approve ${snap.loanToken.symbol} mint/burn float to hook`,
        done: a.hookLoanAllowance >= allowanceTargets.hookLoan,
        active: activeOp === 'allow-hook-loan',
        txHash: txHashes['allow-hook-loan'],
      },
      {
        id: 'allow-hook-note',
        label: `Approve ${snap.noteToken.symbol} inventory allowance to hook`,
        done: a.hookNoteAllowance >= allowanceTargets.hookNote,
        active: activeOp === 'allow-hook-note',
        txHash: txHashes['allow-hook-note'],
      },
      {
        id: 'allow-hook-coll',
        label: `Approve ${snap.collateralToken.symbol} collateral allowance to hook`,
        done: a.hookCollateralAllowance >= allowanceTargets.hookCollateral,
        active: activeOp === 'allow-hook-coll',
        txHash: txHashes['allow-hook-coll'],
      },
      {
        id: 'configure',
        label: 'Configure YieldSpace curve & risk caps on hook',
        done: snap.desk.active,
        active: activeOp === 'configure',
        txHash: txHashes.configure,
      },
      {
        id: 'ship',
        label: 'Ship strategy & virtual budgets on 1inch Aqua',
        detail: `Budgets: ${formatTokenAmount(parsedCurve.vLoan, snap.loanToken.decimals)} ${snap.loanToken.symbol} / ${formatTokenAmount(parsedCurve.vNote, snap.noteToken.decimals)} ${snap.noteToken.symbol}`,
        done: snap.desk.registered,
        active: activeOp === 'ship',
        txHash: txHashes.ship,
      },
    ]
  }, [hookAddress, snap, parsedCurve, parsedRisk, allowanceTargets, activeOp, txHashes])

  async function runRemainingSetupSteps(): Promise<void> {
    if (
      !wallet ||
      !address ||
      !hookAddress ||
      !snap ||
      !parsedCurve.data ||
      !parsedCurve.vLoan ||
      !parsedCurve.vNote ||
      !parsedRisk.riskConfig ||
      busy
    ) {
      return
    }
    if (snap.marketId !== validMarketId || !resolvedNote || !isAddressEqual(resolvedNote, snap.noteAddress)) {
      setError('This hook belongs to another market. Review the draft before continuing.')
      return
    }
    if (!isAddressEqual(address, snap.maker)) {
      setError(`Switch to maker wallet ${snap.maker} to execute setup transactions.`)
      return
    }

    setBusy(true)
    setError(null)
    try {
      if (envMode === 'demo') await ensureDemoGas(wallet, address)
      const a = snap.makerPosition.allowances
      const recordHash = (id: string, h: Hex) => setTxHashes((prev) => ({ ...prev, [id]: h }))

      const approveBounded = async (
        id: string,
        label: string,
        token: Address,
        spender: Address,
        current: bigint,
        target: bigint,
      ) => {
        if (current >= target) return
        setActiveOp(id)
        if (current > 0n) {
          await sendContractTx({
            wallet,
            account: address,
            label: `Reset ${label}`,
            call: { address: token, abi: erc20Abi, functionName: 'approve', args: [spender, 0n] },
            onStatus: setStatus,
            onHash: (h) => recordHash(id, h),
          })
        }
        await sendContractTx({
          wallet,
          account: address,
          label,
          call: { address: token, abi: erc20Abi, functionName: 'approve', args: [spender, target] },
          onStatus: setStatus,
          onHash: (h) => recordHash(id, h),
        })
      }

      if (!a.hookAuthorized) {
        setActiveOp('auth-hook')
        await sendContractTx({
          wallet,
          account: address,
          label: 'Authorize desk hook on Midnight',
          call: {
            address: CONTRACTS.midnight,
            abi: midnightAbi,
            functionName: 'setIsAuthorized',
            args: [hookAddress, true, address],
          },
          onStatus: setStatus,
          onHash: (h) => recordHash('auth-hook', h),
        })
      }

      if (!a.ratifierAuthorized) {
        setActiveOp('auth-ratifier')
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
          onHash: (h) => recordHash('auth-ratifier', h),
        })
      }

      await approveBounded(
        'allow-aqua-loan',
        `Approve ${snap.loanToken.symbol} to Aqua`,
        snap.loanToken.address,
        CONTRACTS.aqua,
        a.aquaLoanAllowance,
        allowanceTargets.aquaLoan,
      )
      await approveBounded(
        'allow-aqua-note',
        `Approve ${snap.noteToken.symbol} to Aqua`,
        snap.noteAddress,
        CONTRACTS.aqua,
        a.aquaNoteAllowance,
        allowanceTargets.aquaNote,
      )
      await approveBounded(
        'allow-hook-loan',
        `Approve ${snap.loanToken.symbol} to Hook`,
        snap.loanToken.address,
        hookAddress,
        a.hookLoanAllowance,
        allowanceTargets.hookLoan,
      )
      await approveBounded(
        'allow-hook-note',
        `Approve ${snap.noteToken.symbol} to Hook`,
        snap.noteAddress,
        hookAddress,
        a.hookNoteAllowance,
        allowanceTargets.hookNote,
      )
      await approveBounded(
        'allow-hook-coll',
        `Approve ${snap.collateralToken.symbol} to Hook`,
        snap.collateralToken.address,
        hookAddress,
        a.hookCollateralAllowance,
        allowanceTargets.hookCollateral,
      )

      if (!snap.desk.active) {
        setActiveOp('configure')
        await sendContractTx({
          wallet,
          account: address,
          label: 'Configure hook pricing & risk limits',
          call: {
            address: hookAddress,
            abi: hookAbi,
            functionName: 'configure',
            args: [
              {
                note: snap.noteAddress,
                curve: CONTRACTS.yieldSpace,
                data: parsedCurve.data,
              },
              parsedRisk.riskConfig,
            ],
          },
          onStatus: setStatus,
          onHash: (h) => recordHash('configure', h),
        })
      }

      // Always read fresh order & strategyHash directly from hook before shipping!
      const [freshOrder, freshHash, freshRegistered] = await Promise.all([
        publicClient.readContract({ address: hookAddress, abi: hookAbi, functionName: 'order' }),
        publicClient.readContract({
          address: hookAddress,
          abi: hookAbi,
          functionName: 'strategyHash',
        }),
        publicClient.readContract({
          address: hookAddress,
          abi: hookAbi,
          functionName: 'isRegistered',
        }),
      ])

      if (!freshRegistered) {
        if (computeOrderHash(freshOrder) !== freshHash) {
          throw new Error('Encoded hook order hash did not match hook.strategyHash().')
        }
        setActiveOp('ship')
        const shipReceipt = await sendContractTx({
          wallet,
          account: address,
          label: 'Ship strategy on 1inch Aqua',
          call: {
            address: CONTRACTS.aqua,
            abi: aquaAbi,
            functionName: 'ship',
            args: [
              CONTRACTS.router,
              encodeSwapOrder(freshOrder),
              [snap.loanToken.address, snap.noteAddress],
              [parsedCurve.vLoan, parsedCurve.vNote],
            ],
          },
          onStatus: setStatus,
          onHash: (h) => recordHash('ship', h),
        })

        setReceiptModal({
          title: 'Desk live on 1inch Aqua',
          subtitle: 'Hook configured and strategy shipped.',
          hash: shipReceipt.transactionHash,
          rows: [
            { label: 'Desk hook', value: `${hookAddress.slice(0, 8)}…${hookAddress.slice(-6)}` },
            {
              label: 'Cash budget',
              value: `${formatTokenAmount(parsedCurve.vLoan, snap.loanToken.decimals)} ${snap.loanToken.symbol}`,
            },
            {
              label: 'Note budget',
              value: `${formatTokenAmount(parsedCurve.vNote, snap.noteToken.decimals)} ${snap.noteToken.symbol}`,
            },
          ],
        })
      }
      finished.current = true
      deleteWizardDraft(draftId)

      setStatus('All desk setup steps complete.')
      await Promise.all([
        hookQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: queryKeys.desks.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.all() }),
      ])
    } catch (err) {
      setError(friendlyError(err))
      setStatus('Setup paused. Completed steps remain saved on chain.')
    } finally {
      setBusy(false)
      setActiveOp(null)
    }
  }

  return {
    draftId,
    step,
    setStep,
    address,
    isConnected,
    isWrongChain,
    switchToBase: () => switchChainAsync({ chainId: CHAIN.id }),
    marketId,
    setMarketId: (id: string) => {
      setMarketId(id)
      setStatus('')
      setError(null)
      setCollateralIndex(0)
      setHookAddress(undefined)
      setNoteAddress(undefined)
      setTxHashes({})
    },
    marketInfo,
    pendingDeployment: !!pendingDeployment,
    marketLoading: marketQuery.isPending,
    marketError: marketQuery.error ? friendlyError(marketQuery.error) : null,
    resolvedNote,
    hookAddress,
    // Step 2
    sensitivity,
    setSensitivity,
    rateFloorPct,
    setRateFloorPct,
    feeBps,
    setFeeBps,
    virtualLoan,
    setVirtualLoan,
    virtualNote,
    setVirtualNote,
    parsedCurve,
    previewRate: previewQuery.data?.annualRate,
    previewMarginalPrice: previewQuery.data?.marginalPrice,
    previewError: previewQuery.error ? friendlyError(previewQuery.error) : null,
    previewLoading: previewQuery.isFetching,
    // Step 3
    collateralIndex,
    setCollateralIndex,
    maxDebt,
    setMaxDebt,
    maxCollateral,
    setMaxCollateral,
    targetUtilizationPct,
    setTargetUtilizationPct,
    maxMintFront,
    setMaxMintFront,
    maxBurnCost,
    setMaxBurnCost,
    autoBurn,
    setAutoBurn,
    useUnlimitedAllowances,
    setUseUnlimitedAllowances,
    parsedRisk,
    // Step 4 & 5
    snap,
    setupChecklist,
    txHashes,
    busy,
    activeOp,
    status,
    error,
    createCanonicalNote,
    deployDeskHook,
    runRemainingSetupSteps,
    receiptModal,
    dismissReceipt: () => setReceiptModal(null),
  }
}
