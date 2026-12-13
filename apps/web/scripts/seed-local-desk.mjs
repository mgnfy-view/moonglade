import { bitcoinMarketId } from '../../../infra/demo-sandbox/gateway/faucet.mjs'
// Add competing quotes and collateral markets to the disposable localhost fork.
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { createPublicClient, createTestClient, createWalletClient, encodeAbiParameters, erc20Abi, http, parseAbiParameters, toHex } from 'viem'
import { foundry } from 'viem/chains'
import { aquaAbi, hookAbi, midnightAbi, noteFactoryAbi, noteAbi, oracleAbi } from '../src/lib/abis.ts'
import { MOONGLADE_DESK_HOOK_ARTIFACT as artifact } from '../src/lib/artifacts/moongladeDeskHook.ts'

const port = Number(process.env.MOONGLADE_RPC_PORT || 8545)
const transport = http(`http://127.0.0.1:${port}`)
const client = createPublicClient({ chain: foundry, transport })
const node = createTestClient({ chain: foundry, mode: 'anvil', transport })
const info = await node.request({ method: 'anvil_nodeInfo' })
if (await client.getChainId() !== foundry.id || Number(info.forkConfig?.forkBlockNumber) !== 54118782) {
  throw new Error('Expected the pinned local Base development fork.')
}
const manifest = JSON.parse(readFileSync(process.env.MANIFEST_PATH, 'utf8'))
const { chainId, deskA, contracts } = manifest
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

const [pricing, risk] = await Promise.all(
  ['curveConfig', 'riskConfig'].map(method => read(reference, hookAbi, method)),
)
const unit = 10n ** 6n
const offers = []
async function ship(noteAddress, collateral, maxCollateral, fee, loanToken) {
  const deployed = await confirmed(await wallet.deployContract({
    abi: artifact.constructorAbi, bytecode: artifact.bytecode, args: [maker, noteAddress, contracts.router],
  }))
  const hook = deployed.contractAddress
  await write(contracts.midnight, midnightAbi, 'setIsAuthorized', [hook, true, maker])
  await write(loanToken, erc20Abi, 'approve', [hook, 100_000n * unit])
  await write(noteAddress, erc20Abi, 'approve', [hook, 100_000n * unit])
  await write(collateral, erc20Abi, 'approve', [hook, maxCollateral])
  // The two trailing bytes encode the YieldSpace fee in basis points.
  const data = pricing.data.slice(0, -4) + fee.toString(16).padStart(4, '0')
  await write(hook, hookAbi, 'configure', [{ ...pricing, note: noteAddress, data }, { ...risk, maxCollateral }])
  const order = await read(hook, hookAbi, 'order')
  const tokens = await read(hook, hookAbi, 'tokens')
  const strategy = encodeAbiParameters(parseAbiParameters('(address maker,uint256 traits,bytes data)'), [order])
  await write(contracts.aqua, aquaAbi, 'ship', [contracts.router, strategy, tokens, [10_000n * unit, 11_000n * unit]])
  if (!await read(hook, hookAbi, 'active') || !await read(hook, hookAbi, 'isRegistered') ||
      !await read(hook, hookAbi, 'currentRate')) throw new Error('Local desk is not quoting.')
  const marketId = await read(noteAddress, noteAbi, 'marketId')
  const maturity = await read(noteAddress, noteAbi, 'maturity')
  offers.push({ hook, note: noteAddress, marketId, maturity: String(maturity), collateral })
  console.log(`[seed] Desk ${hook} · ${fee} bps · ${marketId}`)
}

// Reuse the fork's real collateral parameters, but create notes with the local chain ID.
const bitcoinTemplate = await read(contracts.midnight, midnightAbi, 'toMarket',
  [bitcoinMarketId])
const etherTemplate = await read(contracts.midnight, midnightAbi, 'toMarket', [deskA.marketId])
const bitcoin = bitcoinTemplate.collateralParams[0]
if (bitcoin.token.toLowerCase() !== '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf' ||
    bitcoinTemplate.loanToken.toLowerCase() !== contracts.usdc.toLowerCase() ||
    !await read(bitcoin.oracle, oracleAbi, 'price')) throw new Error('Invalid fork cbBTC market')

if (!manifest.faucetTokens.some(t => t.address === bitcoin.token)) throw new Error('Missing demo cbBTC market')

async function fundMaker(token, target) {
  if (await read(token, erc20Abi, 'balanceOf', [maker]) < target) {
    await node.request({ method: 'anvil_dealERC20', params: [maker, token, toHex(target)] })
  }
}
await fundMaker(bitcoin.token, 20n * 10n ** 8n)

const long = BigInt(deskA.maturity)
const short = long - 90n * 86400n
await ship(note, contracts.weth, 10n ** 19n, 25, contracts.usdc)

// The Base EURC/WETH template has a live oracle. Set new terms only on this disposable fork.
const euroTemplate = await read(contracts.midnight, midnightAbi, 'toMarket',
  ['0x914b3aa84e1ca8d30939ce708061fb36d6e201ef9dc0470bc563320047bca279'])
const euro = manifest.faucetTokens.find(t => t.address === euroTemplate.loanToken)
const euroTerms = []
if (euro && euro.decimals === 6 && euroTemplate.collateralParams[0].token.toLowerCase() === contracts.weth.toLowerCase()
    && await read(euroTemplate.collateralParams[0].oracle, oracleAbi, 'price')) {
  await fundMaker(euro.address, 100_000n * unit)
  await write(euro.address, erc20Abi, 'approve', [contracts.aqua, 100_000n * unit])
  euroTerms.push([euroTemplate, short, 16], [euroTemplate, long, 19])
} else {
  console.warn('[seed] EURC unavailable. Only USDC desks will be seeded.')
}
for (const [template, maturity, fee] of [
  [etherTemplate, short, 12], [bitcoinTemplate, short, 15], [bitcoinTemplate, long, 18], ...euroTerms,
]) {
  const market = { ...template, maturity, chainId: BigInt(chainId) }
  const { request, result } = await client.simulateContract({
    address: contracts.factory, abi: noteFactoryAbi, functionName: 'create', args: [market], account: maker,
  })
  await confirmed(await wallet.writeContract(request))
  const collateral = market.collateralParams[0].token
  const cap = collateral === bitcoin.token ? 10n ** 8n : 10n ** 19n
  await write(result, erc20Abi, 'approve', [contracts.aqua, 100_000n * unit])
  await ship(result, collateral, cap, fee, market.loanToken)
}
manifest.offers = offers
writeFileSync(process.env.MANIFEST_PATH + '.tmp', JSON.stringify(manifest))
renameSync(process.env.MANIFEST_PATH + '.tmp', process.env.MANIFEST_PATH)
