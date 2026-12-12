import { isAddressEqual, type Abi, type Address, type Hex, type WalletClient } from 'viem'
import { publicClient } from './client'
import { assertWalletEnvironment } from './environment'
import { CHAIN } from './contracts'

export class TransactionReplacedError extends Error {}
export class TransactionRevertedError extends Error {}

export interface TxStepItem {
  id: string
  label: string
  detail?: string
  done: boolean
  active?: boolean
  txHash?: Hex
}

export interface ContractWriteSpec {
  address: Address
  abi: Abi
  functionName: string
  args?: readonly unknown[]
}

export async function assertConnectedWallet(wallet: WalletClient, expectedAccount: Address) {
  assertWalletEnvironment(wallet)
  const [connectedChain, rpcChain, accounts] = await Promise.all([
    wallet.getChainId(),
    publicClient.getChainId(),
    wallet.getAddresses(),
  ])
  assertWalletEnvironment(wallet)
  const resolvedAddress = wallet.account?.address ?? accounts[0]
  if (
    connectedChain !== CHAIN.id ||
    rpcChain !== CHAIN.id ||
    !resolvedAddress ||
    !isAddressEqual(resolvedAddress, expectedAccount)
  ) {
    throw new Error('Wallet account or network changed. Reconnect on Base before continuing.')
  }
}

export async function sendContractTx({
  wallet,
  account,
  label,
  call,
  onStatus,
  onHash,
  onSigning,
}: {
  wallet: WalletClient
  account: Address
  label: string
  call: ContractWriteSpec
  onStatus?: (message: string) => void
  onSigning?: () => void
  onHash?: (hash: Hex) => void
}) {
  await assertConnectedWallet(wallet, account)
  onStatus?.(`Simulating: ${label}`)

  const { request } = await publicClient.simulateContract({
    address: call.address,
    abi: call.abi,
    functionName: call.functionName,
    args: call.args,
    account,
  })

  const estimatedGas = await publicClient.estimateContractGas({
    address: call.address,
    abi: call.abi,
    functionName: call.functionName,
    args: call.args,
    account,
  })
  const gas = (estimatedGas * 130n + 99n) / 100n

  await assertConnectedWallet(wallet, account)
  onStatus?.(`Confirm in wallet: ${label}`)
  onSigning?.()
  const hash = await wallet.writeContract({
    ...request,
    account: wallet.account ?? account,
    chain: CHAIN,
    gas,
  })

  onHash?.(hash)
  onStatus?.(`Waiting for confirmation: ${label}`)

  return waitForConfirmedTx(hash, label, onHash)
}

export async function waitForConfirmedTx(hash: Hex, label: string, onHash?: (hash: Hex) => void) {
  let replaced = false
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    confirmations: 1,
    onReplaced: ({ reason, transactionReceipt }) => {
      if (reason === 'repriced') onHash?.(transactionReceipt.transactionHash)
      else replaced = true
    },
  })

  if (replaced) {
    throw new TransactionReplacedError(`${label} was cancelled or replaced. Review the current state before continuing.`)
  }
  if (receipt.status !== 'success') {
    throw new TransactionRevertedError(`${label} reverted on chain. Refresh state before retrying.`)
  }

  return receipt
}
