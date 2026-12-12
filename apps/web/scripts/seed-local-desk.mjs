// Ship a second offer for the active manifest note on the disposable localhost fork.
import { readFileSync } from 'node:fs'
import { createPublicClient, createTestClient, createWalletClient, encodeAbiParameters, http, parseAbiParameters } from 'viem'
import { foundry } from 'viem/chains'
import { aquaAbi, erc20Abi, hookAbi, midnightAbi } from '../src/lib/abis.ts'
import { MOONGLADE_DESK_HOOK_ARTIFACT as artifact } from '../src/lib/artifacts/moongladeDeskHook.ts'

const port = Number(process.env.MOONGLADE_RPC_PORT || 8545)
const transport = http(`http://127.0.0.1:${port}`)
const client = createPublicClient({ chain: foundry, transport })
const node = createTestClient({ chain: foundry, mode: 'anvil', transport })
const info = await node.request({ method: 'anvil_nodeInfo' })
if (await client.getChainId() !== foundry.id || Number(info.forkConfig?.forkBlockNumber) !== 54118782) {
  throw new Error('Expected the pinned local Base development fork.')
}
const { chainId, deskA, contracts } = JSON.parse(readFileSync(process.env.MANIFEST_PATH, 'utf8'))
if (chainId !== foundry.id) throw new Error('Expected the local Demo manifest.')

const { hook: reference, maker, note } = deskA
const wallet = createWalletClient({ account: maker, chain: foundry, transport })
const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args })

async function confirmed(hash) {
  const receipt = await client.waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success') throw new Error(`Local setup reverted in ${hash}`)
  return receipt
}

async function write(address, abi, functionName, args) {
  const { request } = await client.simulateContract({ address, abi, functionName, args, account: maker })
  return confirmed(await wallet.writeContract(request))
}

const [pricing, risk, tokens] = await Promise.all(
  ['curveConfig', 'riskConfig', 'tokens'].map(method => read(reference, hookAbi, method)),
)
const deployed = await confirmed(await wallet.deployContract({
  abi: artifact.constructorAbi, bytecode: artifact.bytecode, args: [maker, note, contracts.router],
}))
const hook = deployed.contractAddress
await write(contracts.midnight, midnightAbi, 'setIsAuthorized', [hook, true, maker])
for (const token of [contracts.usdc, note, contracts.weth]) {
  const allowance = await read(token, erc20Abi, 'allowance', [maker, reference])
  await write(token, erc20Abi, 'approve', [hook, allowance])
}
// YieldSpace encodes the fee in the last two bytes. Quote the same reserve ratio at 25 bps.
await write(hook, hookAbi, 'configure', [{ ...pricing, data: `${pricing.data.slice(0, -4)}0019` }, risk])
const order = await read(hook, hookAbi, 'order')
const strategy = encodeAbiParameters(parseAbiParameters('(address maker,uint256 traits,bytes data)'), [order])
await write(contracts.aqua, aquaAbi, 'ship', [contracts.router, strategy, tokens, [10_000n * 10n ** 6n, 11_000n * 10n ** 6n]])
if (!(await read(hook, hookAbi, 'active'))) throw new Error('Second local desk is inactive.')
console.log(`Second local desk shipped at ${hook}`)
