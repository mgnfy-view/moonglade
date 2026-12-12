import { isAddressEqual, type Address, type Hex, type WalletClient } from 'viem'
import { aquaAbi, hookAbi } from '../../lib/abis'
import { publicClient } from '../../lib/client'
import { CONTRACTS } from '../../lib/contracts'
import { encodeSwapOrder } from '../../lib/curve'
import { loadDeskSnapshot, type DeskSnapshot } from '../../lib/desks'
import {
  sendContractTx, TransactionReplacedError, TransactionRevertedError, waitForConfirmedTx,
  type ContractWriteSpec,
} from '../../lib/tx'
import {
  nextReconfigurationStep, readReconfiguration, reconfigurationKey, reconfigurationTerms,
  saveReconfiguration, steps, walletRejectedRequest, type Reconfiguration, type ReconfigureInputs, type Step,
} from './reconfiguration'

export async function executeReconfiguration({
  wallet, address, snap, inputs, recoveryKey, setStatus, setTxHash,
}: {
  wallet: WalletClient
  address: Address
  snap: Pick<DeskSnapshot, 'hookAddress' | 'strategyHash' | 'loanToken' | 'noteToken' | 'collateralOptions'>
  inputs: ReconfigureInputs
  recoveryKey: string
  setStatus: (message: string) => void
  setTxHash: (hash: Hex) => void
}) {
  const hookAddress = snap.hookAddress
  const assertScope = () => {
    if (recoveryKey !== reconfigurationKey(hookAddress, address)) {
      throw new Error('Environment changed. Open this update in its original environment.')
    }
  }
  assertScope()
  const saved = readReconfiguration(recoveryKey)
  if (saved && (Object.keys(inputs) as (keyof ReconfigureInputs)[]).some(key => inputs[key] !== saved.inputs[key])) {
    throw new Error('The saved update changed. Review the current inputs before continuing.')
  }
  const draft: Reconfiguration = saved ?? { originalHash: snap.strategyHash, inputs, attempts: {} }
  const terms = reconfigurationTerms(draft.inputs, snap)
  const save = () => saveReconfiguration(recoveryKey, draft)
  if (!saved) save()

  function record(step: Step, hash: Hex, status: 'pending' | 'confirmed' | 'failed') {
    delete draft.signing
    draft.attempts[step] = { hash, status }
    setTxHash(hash)
    save()
  }

  async function trackReceipt(step: Step, send: () => ReturnType<typeof waitForConfirmedTx>) {
    try {
      const receipt = await send()
      record(step, receipt.transactionHash, 'confirmed')
    } catch (err) {
      const attempt = draft.attempts[step]
      if (attempt && (err instanceof TransactionReplacedError || err instanceof TransactionRevertedError)) {
        record(step, attempt.hash, 'failed')
      } else if (draft.signing === step && walletRejectedRequest(err)) {
        delete draft.signing
        save()
      }
      throw err
    }
  }

  for (const step of Object.keys(steps) as Step[]) {
    const attempt = draft.attempts[step]
    if (attempt?.status !== 'pending') continue
    setStatus(`Checking submitted transaction: ${steps[step]}`)
    await trackReceipt(step, () => waitForConfirmedTx(attempt.hash, steps[step], hash => record(step, hash, 'pending')))
  }

  while (true) {
    assertScope()
    const live = await loadDeskSnapshot(hookAddress, address)
    assertScope()
    if (!isAddressEqual(live.maker, address)) throw new Error('Reconnect the wallet that owns this desk.')
    const step = nextReconfigurationStep(draft, live, terms)
    if (draft.signing === step) {
      throw new Error('The wallet request has no saved hash. Wait for its receipt, or confirm that the wallet cancelled it before retrying.')
    }
    if (draft.signing) {
      delete draft.signing
      save()
    }
    if (step === 'done') {
      const hash = draft.attempts.ship?.status === 'confirmed' ? draft.attempts.ship.hash : undefined
      saveReconfiguration(recoveryKey, null)
      return { live, inputs: draft.inputs, hash }
    }

    const tokens = [live.loanToken.address, live.noteAddress] as const
    let call: ContractWriteSpec
    switch (step) {
      case 'deactivate':
        call = { address: hookAddress, abi: hookAbi, functionName: 'deactivate' }
        break
      case 'dock':
        call = { address: CONTRACTS.aqua, abi: aquaAbi, functionName: 'dock', args: [CONTRACTS.router, draft.originalHash, tokens] }
        break
      case 'configure': {
        const configure = {
          address: hookAddress, abi: hookAbi, functionName: 'configure',
          args: [{ note: live.noteAddress, curve: CONTRACTS.yieldSpace, data: terms.pricingData }, terms.risk],
        } as const
        const { result } = await publicClient.simulateContract({ ...configure, account: address })
        draft.targetHash = result
        save()
        call = configure
        break
      }
      case 'ship':
        call = { address: CONTRACTS.aqua, abi: aquaAbi, functionName: 'ship', args: [CONTRACTS.router, encodeSwapOrder(live.order), tokens, [terms.vLoan, terms.vNote]] }
        break
    }

    await trackReceipt(step, () => sendContractTx({
      wallet, account: address, label: steps[step], call, onStatus: setStatus,
      onSigning: () => {
        assertScope()
        draft.signing = step
        save()
      },
      onHash: hash => record(step, hash, 'pending'),
    }))
  }
}
