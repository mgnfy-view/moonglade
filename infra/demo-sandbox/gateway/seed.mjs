import { stockFaucet } from './faucet.mjs'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  concatHex,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  http,
  keccak256,
  parseAbi,
  parseEther,
  toHex,
  zeroAddress,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base } from 'viem/chains'
import { MOONGLADE_DESK_HOOK_BYTECODE, MOONGLADE_DESK_HOOK_CONSTRUCTOR_ABI } from './hookArtifact.mjs'

const ANVIL_URL = process.env.ANVIL_URL || 'http://anvil:8545'
const MANIFEST_PATH = process.env.MANIFEST_PATH || '/data/demo-manifest.json'
const CHAIN_ID = Number(process.env.DEMO_CHAIN_ID || 8453)
const FORCE_RESEED = process.argv.includes('--force')

const DEFAULT_TREASURY_PK =
  process.env.DEMO_TREASURY_PRIVATE_KEY ||
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'
const DEFAULT_DEPLOYER_PK =
  process.env.DEMO_DEPLOYER_PRIVATE_KEY ||
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'

const CONTRACTS = {
  factory: '0xD44e3f86096F7e9B9ee143c688D9b77f2D884911',
  ratifier: '0x03F4b7cC154C52f19C4218efb55358Cf9B20A852',
  note: '0x1c98484DD2F116219fE919af98A7DC1568f1c7b1',
  yieldSpace: '0xE266e34d51b43684429B6081E8E522eD1D3fDafc',
  router: '0x0E55412F919a61B95070cE1D8afdA366910A4806',
  midnight: '0xAdedD8ab6dE832766Fedf0FaC4992E5C4D3EA18A',
  aqua: '0x1111113CCf1426A8E30e2bfF5E005d929bF6a90a',
  usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  weth: '0x4200000000000000000000000000000000000006',
}

const CANONICAL_MARKET_ID = '0x2231090fb0a9859a42ec77b8db118af2f725d06471390e326fbe5eeb9724af02'
const MAX_TICK = 6744n
const WAD = 10n ** 18n
const MAX_UINT256 = (1n << 256n) - 1n

const BASE_USDC_WHALES = [
  '0x3304E22DDaa22bCdC5fCa2269b418046aE7b566A',
  '0x0B0A5886664376F59C351ba3f598C8A8B480A629',
  '0xcdac0d6c6c59727a65f871236188350531885c43',
]

const MARKET_COMPONENTS = [
  { name: 'chainId', type: 'uint256' },
  { name: 'midnight', type: 'address' },
  { name: 'loanToken', type: 'address' },
  {
    name: 'collateralParams',
    type: 'tuple[]',
    components: [
      { name: 'token', type: 'address' },
      { name: 'lltv', type: 'uint256' },
      { name: 'liquidationCursor', type: 'uint256' },
      { name: 'oracle', type: 'address' },
    ],
  },
  { name: 'maturity', type: 'uint256' },
  { name: 'rcfThreshold', type: 'uint256' },
  { name: 'enterGate', type: 'address' },
  { name: 'liquidatorGate', type: 'address' },
]

const factoryAbi = [
  {
    type: 'function',
    name: 'create',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_market', type: 'tuple', components: MARKET_COMPONENTS }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'notes',
    stateMutability: 'view',
    inputs: [{ name: 'marketId', type: 'bytes32' }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'event',
    name: 'MoongladeNoteCreated',
    inputs: [
      { name: '_marketId', type: 'bytes32', indexed: true },
      { name: '_wrapper', type: 'address', indexed: true },
    ],
  },
]

const midnightAbi = [
  {
    type: 'function',
    name: 'toMarket',
    stateMutability: 'view',
    inputs: [{ name: 'id', type: 'bytes32' }],
    outputs: [{ name: '', type: 'tuple', components: MARKET_COMPONENTS }],
  },
  {
    type: 'function',
    name: 'supplyCollateral',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'market', type: 'tuple', components: MARKET_COMPONENTS },
      { name: 'collateralIndex', type: 'uint256' },
      { name: 'assets', type: 'uint256' },
      { name: 'onBehalf', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'withdrawCollateral',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'market', type: 'tuple', components: MARKET_COMPONENTS },
      { name: 'collateralIndex', type: 'uint256' },
      { name: 'assets', type: 'uint256' },
      { name: 'onBehalf', type: 'address' },
      { name: 'receiver', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'repay',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'market', type: 'tuple', components: MARKET_COMPONENTS },
      { name: 'units', type: 'uint256' },
      { name: 'onBehalf', type: 'address' },
      { name: 'callback', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setIsAuthorized',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'authorized', type: 'address' },
      { name: 'newIsAuthorized', type: 'bool' },
      { name: 'onBehalf', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'isAuthorized',
    stateMutability: 'view',
    inputs: [
      { name: 'authorizer', type: 'address' },
      { name: 'authorized', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'debt',
    stateMutability: 'view',
    inputs: [
      { name: 'id', type: 'bytes32' },
      { name: 'user', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint128' }],
  },
  {
    type: 'function',
    name: 'withdrawable',
    stateMutability: 'view',
    inputs: [{ name: 'id', type: 'bytes32' }],
    outputs: [{ name: '', type: 'uint128' }],
  },
]

const noteAbi = parseAbi([
  'function symbol() view returns (string)',
  'function maturity() view returns (uint256)',
  'function marketId() view returns (bytes32)',
  'function approve(address spender, uint256 value) returns (bool)',
  'function balanceOf(address owner) view returns (uint256)',
  'function mintFromPosition(uint256 _shares, uint256 _maxUnits, uint256 _maxFront, address _borrower, address _receiver, uint256 _tick) returns (uint256, uint256)',
  'function redeem(uint256 _shares, address _receiver) returns (uint256)',
])

const hookAbi = [
  {
    type: 'function',
    name: 'configure',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: '_curve',
        type: 'tuple',
        components: [
          { name: 'note', type: 'address' },
          { name: 'curve', type: 'address' },
          { name: 'data', type: 'bytes' },
        ],
      },
      {
        name: '_risk',
        type: 'tuple',
        components: [
          { name: 'maxDebt', type: 'uint256' },
          { name: 'maxMintFront', type: 'uint256' },
          { name: 'maxBurnCost', type: 'uint256' },
          { name: 'collateralIndex', type: 'uint256' },
          { name: 'targetUtilization', type: 'uint256' },
          { name: 'maxCollateral', type: 'uint256' },
          { name: 'autoBurn', type: 'bool' },
        ],
      },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'order',
    stateMutability: 'view',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'maker', type: 'address' },
          { name: 'traits', type: 'uint256' },
          { name: 'data', type: 'bytes' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'tokens',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address[]' }],
  },
  {
    type: 'function',
    name: 'active',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'isRegistered',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'currentRate',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
]

const aquaAbi = parseAbi([
  'function ship(address app, bytes strategy, address[] tokens, uint256[] amounts) returns (bytes32)',
])

const usdcAbi = parseAbi([
  'function balanceOf(address owner) view returns (uint256)',
  'function approve(address spender, uint256 value) returns (bool)',
  'function transfer(address to, uint256 value) returns (bool)',
  'function masterMinter() view returns (address)',
  'function configureMinter(address minter, uint256 minterAllowedAmount) returns (bool)',
  'function mint(address to, uint256 amount) returns (bool)',
])

const wethAbi = parseAbi([
  'function deposit() payable',
  'function approve(address spender, uint256 value) returns (bool)',
  'function balanceOf(address owner) view returns (uint256)',
])

const oracleAbi = parseAbi(['function price() view returns (uint256)'])

const chain = { ...base, id: CHAIN_ID }
const publicClient = createPublicClient({ chain, transport: http(ANVIL_URL, { timeout: 30_000 }) })

const deployerAccount = privateKeyToAccount(DEFAULT_DEPLOYER_PK)
const treasuryAccount = privateKeyToAccount(DEFAULT_TREASURY_PK)

const deployerWallet = createWalletClient({
  account: deployerAccount,
  chain,
  transport: http(ANVIL_URL, { timeout: 30_000 }),
})

const treasuryWallet = createWalletClient({
  account: treasuryAccount,
  chain,
  transport: http(ANVIL_URL, { timeout: 30_000 }),
})

async function rpc(method, params = []) {
  const res = await fetch(ANVIL_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
  })
  const data = await res.json()
  if (data.error) throw new Error(`${method} failed: ${data.error.message}`)
  return data.result
}

async function sendAndConfirm(wallet, txParams) {
  const hash = await wallet.writeContract({ ...txParams, chain })
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success') {
    throw new Error(`Transaction reverted (${txParams.functionName}): ${hash}`)
  }
  return receipt
}

function encodeYieldSpaceParams(sensitivity, rateFloor, feeBps) {
  return concatHex([
    toHex(sensitivity, { size: 8 }),
    toHex(rateFloor, { size: 8 }),
    toHex(feeBps, { size: 2 }),
  ])
}

function encodeSwapOrder(order) {
  return encodeAbiParameters(
    [
      {
        type: 'tuple',
        components: [
          { name: 'maker', type: 'address' },
          { name: 'traits', type: 'uint256' },
          { name: 'data', type: 'bytes' },
        ],
      },
    ],
    [order],
  )
}

async function isExistingManifestValid() {
  if (FORCE_RESEED || !existsSync(MANIFEST_PATH)) return false
  try {
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
    if (!manifest?.deskA?.hook || !manifest?.noteB?.note || !manifest?.noteB?.marketId) return false
    const [hookCode, noteCode, active, withdrawable] = await Promise.all([
      publicClient.getCode({ address: manifest.deskA.hook }),
      publicClient.getCode({ address: manifest.noteB.note }),
      publicClient.readContract({
        address: manifest.deskA.hook,
        abi: hookAbi,
        functionName: 'active',
      }),
      publicClient.readContract({
        address: CONTRACTS.midnight,
        abi: midnightAbi,
        functionName: 'withdrawable',
        args: [manifest.noteB.marketId],
      }),
    ])
    return Boolean(hookCode && hookCode !== '0x' && noteCode && noteCode !== '0x' && active && withdrawable > 0n)
  } catch {
    return false
  }
}

async function ensureUsdcFunds(targetAddress, amount) {
  const current = await publicClient.readContract({
    address: CONTRACTS.usdc,
    abi: usdcAbi,
    functionName: 'balanceOf',
    args: [targetAddress],
  })
  if (current >= amount) return

  try {
    const masterMinter = await publicClient.readContract({
      address: CONTRACTS.usdc,
      abi: usdcAbi,
      functionName: 'masterMinter',
    })
    await rpc('anvil_setBalance', [masterMinter, toHex(parseEther('2'))])
    await rpc('anvil_impersonateAccount', [masterMinter])
    const masterWallet = createWalletClient({
      account: masterMinter,
      chain,
      transport: http(ANVIL_URL, { timeout: 30_000 }),
    })
    await sendAndConfirm(masterWallet, {
      address: CONTRACTS.usdc,
      abi: usdcAbi,
      functionName: 'configureMinter',
      args: [targetAddress, 50_000_000n * 10n ** 6n],
    })
    await rpc('anvil_stopImpersonatingAccount', [masterMinter])
    await sendAndConfirm(treasuryWallet, {
      address: CONTRACTS.usdc,
      abi: usdcAbi,
      functionName: 'mint',
      args: [targetAddress, amount],
    })
    console.log('[seed] Minted USDC via FiatToken masterMinter.')
    return
  } catch (err) {
    console.warn('[seed] masterMinter path unavailable, falling back to whale transfer:', err.message)
  }

  for (const whale of BASE_USDC_WHALES) {
    const bal = await publicClient.readContract({
      address: CONTRACTS.usdc,
      abi: usdcAbi,
      functionName: 'balanceOf',
      args: [whale],
    })
    if (bal >= amount) {
      await rpc('anvil_setBalance', [whale, toHex(parseEther('2'))])
      await rpc('anvil_impersonateAccount', [whale])
      const whaleWallet = createWalletClient({
        account: whale,
        chain,
        transport: http(ANVIL_URL, { timeout: 30_000 }),
      })
      await sendAndConfirm(whaleWallet, {
        address: CONTRACTS.usdc,
        abi: usdcAbi,
        functionName: 'transfer',
        args: [targetAddress, amount],
      })
      await rpc('anvil_stopImpersonatingAccount', [whale])
      console.log(`[seed] Funded USDC from whale ${whale}.`)
      return
    }
  }

  throw new Error('Unable to acquire USDC on the Base fork for demo treasury.')
}

async function main() {
  console.log(`[seed] Connecting to Anvil at ${ANVIL_URL} (chain ${CHAIN_ID})...`)

  const [midnightCode, factoryCode] = await Promise.all([
    publicClient.getCode({ address: CONTRACTS.midnight }),
    publicClient.getCode({ address: CONTRACTS.factory }),
  ])
  if (!midnightCode || midnightCode === '0x' || !factoryCode || factoryCode === '0x') {
    throw new Error('Base mainnet contracts are not reachable on the Anvil fork.')
  }

  if (process.argv.includes('--refresh-only')) {
    const existing = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
    if (existing.chainId !== CHAIN_ID || existing.faucetTreasury !== treasuryAccount.address) {
      throw new Error('Sandbox identity changed.')
    }
    return publishManifest(existing, true)
  }

  if (await isExistingManifestValid()) {
    const existing = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
    if (existing.faucetTreasury !== treasuryAccount.address || existing.chainId !== CHAIN_ID) {
      throw new Error('Existing sandbox does not match the configured chain and treasury.')
    }
    await publishManifest(existing)
    return
  }

  // 1. Fund deployer & treasury ETH, USDC, and WETH
  await rpc('anvil_setBalance', [deployerAccount.address, toHex(parseEther('1000'))])
  await rpc('anvil_setBalance', [treasuryAccount.address, toHex(parseEther('1000'))])

  await ensureUsdcFunds(treasuryAccount.address, 2_000_000n * 10n ** 6n)

  const currentWeth = await publicClient.readContract({
    address: CONTRACTS.weth,
    abi: wethAbi,
    functionName: 'balanceOf',
    args: [treasuryAccount.address],
  })
  if (currentWeth < 120n * WAD) {
    const wrapHash = await treasuryWallet.writeContract({
      address: CONTRACTS.weth,
      abi: wethAbi,
      functionName: 'deposit',
      value: 160n * WAD,
      chain,
    })
    await publicClient.waitForTransactionReceipt({ hash: wrapHash })
    console.log('[seed] Wrapped 160 ETH into WETH for treasury.')
  }

  // Authorize shared ratifier for treasury
  const ratifierAuthorized = await publicClient.readContract({
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'isAuthorized',
    args: [treasuryAccount.address, CONTRACTS.ratifier],
  })
  if (!ratifierAuthorized) {
    await sendAndConfirm(treasuryWallet, {
      address: CONTRACTS.midnight,
      abi: midnightAbi,
      functionName: 'setIsAuthorized',
      args: [CONTRACTS.ratifier, true, treasuryAccount.address],
    })
  }

  // 2. Read canonical Base market template
  const canonicalMarket = await publicClient.readContract({
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'toMarket',
    args: [CANONICAL_MARKET_ID],
  })

  const blockNow = await publicClient.getBlock()
  const collateralParam = canonicalMarket.collateralParams[0]
  const oraclePrice = await publicClient.readContract({
    address: collateralParam.oracle,
    abi: oracleAbi,
    functionName: 'price',
  })
  console.log(`[seed] WETH oracle price: ${oraclePrice.toString()} | Canonical maturity: ${canonicalMarket.maturity}`)

  // Compute safe collateral for minting 50,000 mgNOTE-B (~3x overcollateralized)
  const noteBShares = 50_000n * 10n ** 6n
  const noteBColl = 60n * WAD

  // 3. Create Matured & Repaid mgNOTE-B Fixture
  const maturityB = blockNow.timestamp + 240n
  const marketB = {
    chainId: BigInt(CHAIN_ID),
    midnight: CONTRACTS.midnight,
    loanToken: CONTRACTS.usdc,
    collateralParams: canonicalMarket.collateralParams,
    maturity: maturityB,
    rcfThreshold: canonicalMarket.rcfThreshold,
    enterGate: zeroAddress,
    liquidatorGate: zeroAddress,
  }

  const createNoteBReceipt = await sendAndConfirm(deployerWallet, {
    address: CONTRACTS.factory,
    abi: factoryAbi,
    functionName: 'create',
    args: [marketB],
  })

  let noteBAddress
  let marketIdB
  for (const log of createNoteBReceipt.logs) {
    try {
      const decoded = decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics })
      if (decoded.eventName === 'MoongladeNoteCreated') {
        marketIdB = decoded.args._marketId
        noteBAddress = decoded.args._wrapper
        break
      }
    } catch {
      // ignore non-factory logs
    }
  }
  if (!noteBAddress || !marketIdB) {
    throw new Error('Failed to decode MoongladeNoteCreated event for Note B.')
  }
  console.log(`[seed] Created Note B: ${noteBAddress} (market ${marketIdB}, maturity ${maturityB})`)

  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.weth,
    abi: wethAbi,
    functionName: 'approve',
    args: [CONTRACTS.midnight, noteBColl],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'supplyCollateral',
    args: [marketB, 0n, noteBColl, treasuryAccount.address],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.usdc,
    abi: usdcAbi,
    functionName: 'approve',
    args: [noteBAddress, 100_000n * 10n ** 6n],
  })
  await sendAndConfirm(treasuryWallet, {
    address: noteBAddress,
    abi: noteAbi,
    functionName: 'mintFromPosition',
    args: [noteBShares, MAX_UINT256, MAX_UINT256, treasuryAccount.address, treasuryAccount.address, MAX_TICK],
  })
  console.log('[seed] Minted 50,000 mgNOTE-B to faucet treasury.')

  // Advance chain clock past Note B maturity & repay full Midnight debt so mgNOTE-B is redeemable at par
  await rpc('anvil_setNextBlockTimestamp', [Number(maturityB + 60n)])
  await rpc('evm_mine')

  const debtB = await publicClient.readContract({
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'debt',
    args: [marketIdB, treasuryAccount.address],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.usdc,
    abi: usdcAbi,
    functionName: 'approve',
    args: [CONTRACTS.midnight, debtB * 2n],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'repay',
    args: [marketB, debtB, treasuryAccount.address, zeroAddress, '0x'],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'withdrawCollateral',
    args: [marketB, 0n, noteBColl, treasuryAccount.address, treasuryAccount.address],
  })

  const withdrawableB = await publicClient.readContract({
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'withdrawable',
    args: [marketIdB],
  })
  const noteBSymbol = await publicClient.readContract({
    address: noteBAddress,
    abi: noteAbi,
    functionName: 'symbol',
  })
  await publicClient.simulateContract({
    address: noteBAddress,
    abi: noteAbi,
    functionName: 'redeem',
    args: [1_000n * 10n ** 6n, deployerAccount.address],
    account: treasuryAccount.address,
  })
  console.log(`[seed] Note B matured & repaid! Withdrawable USDC: ${withdrawableB.toString()}`)

  // 4. Pick or create an active 180-day market for Desk A
  const postWarpBlock = await publicClient.getBlock()
  let marketIdA = CANONICAL_MARKET_ID
  let noteAAddress = CONTRACTS.note
  let marketA = canonicalMarket

  if (BigInt(canonicalMarket.maturity) <= postWarpBlock.timestamp + 60n * 86400n) {
    const maturityA = postWarpBlock.timestamp + 180n * 86400n
    marketA = {
      chainId: BigInt(CHAIN_ID),
      midnight: CONTRACTS.midnight,
      loanToken: CONTRACTS.usdc,
      collateralParams: canonicalMarket.collateralParams,
      maturity: maturityA,
      rcfThreshold: canonicalMarket.rcfThreshold,
      enterGate: zeroAddress,
      liquidatorGate: zeroAddress,
    }
    const createNoteAReceipt = await sendAndConfirm(deployerWallet, {
      address: CONTRACTS.factory,
      abi: factoryAbi,
      functionName: 'create',
      args: [marketA],
    })
    for (const log of createNoteAReceipt.logs) {
      try {
        const decoded = decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics })
        if (decoded.eventName === 'MoongladeNoteCreated') {
          marketIdA = decoded.args._marketId
          noteAAddress = decoded.args._wrapper
          break
        }
      } catch {
        // ignore non-factory logs
      }
    }
    console.log(`[seed] Canonical market near/past maturity; created 180d Note A: ${noteAAddress}`)
  } else {
    console.log(`[seed] Using canonical Base Note A: ${noteAAddress}`)
  }

  // Supply 40 WETH collateral to Midnight for Desk A auto-minting
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.weth,
    abi: wethAbi,
    functionName: 'approve',
    args: [CONTRACTS.midnight, 40n * WAD],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'supplyCollateral',
    args: [marketA, 0n, 40n * WAD, treasuryAccount.address],
  })

  // Deploy fresh MoongladeDeskHook owned by treasury
  const deployHookHash = await treasuryWallet.deployContract({
    abi: MOONGLADE_DESK_HOOK_CONSTRUCTOR_ABI,
    bytecode: MOONGLADE_DESK_HOOK_BYTECODE,
    args: [treasuryAccount.address, noteAAddress, CONTRACTS.router],
    chain,
  })
  const deployHookReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHookHash })
  if (deployHookReceipt.status !== 'success' || !deployHookReceipt.contractAddress) {
    throw new Error('Failed to deploy Demo Desk A hook.')
  }
  const hookAAddress = deployHookReceipt.contractAddress
  console.log(`[seed] Deployed Desk A hook: ${hookAAddress}`)

  // Authorize hookA & set bounded allowances
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.midnight,
    abi: midnightAbi,
    functionName: 'setIsAuthorized',
    args: [hookAAddress, true, treasuryAccount.address],
  })

  const boundedCash = 1_000_000n * 10n ** 6n
  const boundedNote = 1_000_000n * 10n ** 6n
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.usdc,
    abi: usdcAbi,
    functionName: 'approve',
    args: [CONTRACTS.aqua, boundedCash],
  })
  await sendAndConfirm(treasuryWallet, {
    address: noteAAddress,
    abi: noteAbi,
    functionName: 'approve',
    args: [CONTRACTS.aqua, boundedNote],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.usdc,
    abi: usdcAbi,
    functionName: 'approve',
    args: [hookAAddress, boundedCash],
  })
  await sendAndConfirm(treasuryWallet, {
    address: noteAAddress,
    abi: noteAbi,
    functionName: 'approve',
    args: [hookAAddress, boundedNote],
  })
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.weth,
    abi: wethAbi,
    functionName: 'approve',
    args: [hookAAddress, 40n * WAD],
  })

  // Configure YieldSpace curve & risk limits (~7.8% APR over 180d with 10 bps swap fee so Lend/Borrow/Sell all quote cleanly)
  const curveData = encodeYieldSpaceParams((8n * WAD) / 10n, (5n * WAD) / 1000n, 10)
  await sendAndConfirm(treasuryWallet, {
    address: hookAAddress,
    abi: hookAbi,
    functionName: 'configure',
    args: [
      { note: noteAAddress, curve: CONTRACTS.yieldSpace, data: curveData },
      {
        maxDebt: 250_000n * 10n ** 6n,
        maxMintFront: 250_000n * 10n ** 6n,
        maxBurnCost: 25_000n * 10n ** 6n,
        collateralIndex: 0n,
        targetUtilization: (8n * WAD) / 10n,
        maxCollateral: 100n * WAD,
        autoBurn: true,
      },
    ],
  })

  const [order, tokens] = await Promise.all([
    publicClient.readContract({ address: hookAAddress, abi: hookAbi, functionName: 'order' }),
    publicClient.readContract({ address: hookAAddress, abi: hookAbi, functionName: 'tokens' }),
  ])
  await sendAndConfirm(treasuryWallet, {
    address: CONTRACTS.aqua,
    abi: aquaAbi,
    functionName: 'ship',
    args: [CONTRACTS.router, encodeSwapOrder(order), tokens, [100_000n * 10n ** 6n, 110_000n * 10n ** 6n]],
  })

  const [active, registered, currentRate, noteASymbol, noteAMaturity] = await Promise.all([
    publicClient.readContract({ address: hookAAddress, abi: hookAbi, functionName: 'active' }),
    publicClient.readContract({ address: hookAAddress, abi: hookAbi, functionName: 'isRegistered' }),
    publicClient.readContract({ address: hookAAddress, abi: hookAbi, functionName: 'currentRate' }),
    publicClient.readContract({ address: noteAAddress, abi: noteAbi, functionName: 'symbol' }),
    publicClient.readContract({ address: noteAAddress, abi: noteAbi, functionName: 'maturity' }),
  ])

  if (!active || !registered || currentRate === 0n) {
    throw new Error(`Desk A verification failed (active=${active}, registered=${registered}, rate=${currentRate})`)
  }
  console.log(`[seed] Desk A live! active=${active} rate=${currentRate.toString()}`)

  // 5. Persist manifest atomically
  const manifest = {
    chainId: CHAIN_ID,
    seededAt: new Date().toISOString(),
    faucetTreasury: treasuryAccount.address,
    deskA: {
      hook: hookAAddress,
      note: noteAAddress,
      marketId: marketIdA,
      maker: treasuryAccount.address,
      maturity: noteAMaturity.toString(),
      symbol: noteASymbol,
    },
    noteB: {
      note: noteBAddress,
      marketId: marketIdB,
      maturity: maturityB.toString(),
      symbol: noteBSymbol,
      withdrawable: withdrawableB.toString(),
    },
    contracts: CONTRACTS,
  }

  await publishManifest(manifest)
}

async function publishManifest(manifest, readOnly = false) {
  const source = '0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb'
  const info = await rpc('anvil_nodeInfo', [])
  const forkBlock = Number(info.forkConfig?.forkBlockNumber)
  if (!Number.isSafeInteger(forkBlock) || forkBlock <= 0 || await publicClient.getChainId() !== CHAIN_ID) {
    throw new Error('Expected the configured Anvil fork.')
  }
  const forkMarkets = []
  const tip = await publicClient.getBlockNumber()
  const event = {
    type: 'event', name: 'MarketCreated', inputs: [
      { name: 'market', type: 'tuple', components: MARKET_COMPONENTS, indexed: false },
      { name: 'id', type: 'bytes32', indexed: true },
    ],
  }
  for (let fromBlock = BigInt(forkBlock) + 1n; fromBlock <= tip; fromBlock += 2000n) {
    const logs = await publicClient.getLogs({
      address: CONTRACTS.midnight, event, strict: true, fromBlock,
      toBlock: fromBlock + 1999n < tip ? fromBlock + 1999n : tip,
    })
    forkMarkets.push(...logs.map(log => log.args.id))
  }

  const params = { client: publicClient, midnightAbi, manifest, source, forkMarkets }
  let directory
  if (readOnly) {
    directory = await stockFaucet(params)
    // A concurrent seed may have replaced the fork or published a new inventory.
    if (JSON.stringify(JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))) !== JSON.stringify(manifest)) return
  } else {
    await rpc('anvil_setBalance', [source, toHex(parseEther('2'))])
    await rpc('anvil_impersonateAccount', [source])
    try {
      const forkWallet = createWalletClient({ account: source, chain, transport: http(ANVIL_URL) })
      directory = await stockFaucet({
        ...params,
        transfer: (address, amount) => sendAndConfirm(forkWallet, {
          address, abi: usdcAbi, functionName: 'transfer', args: [treasuryAccount.address, amount], gas: 300000n,
        }),
      })
    } finally {
      await rpc('anvil_stopImpersonatingAccount', [source])
    }
  }
  Object.assign(manifest, directory, { forkBlock })
  mkdirSync(dirname(MANIFEST_PATH), { recursive: true })
  const tmpPath = `${MANIFEST_PATH}.${process.pid}.tmp`
  writeFileSync(tmpPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  renameSync(tmpPath, MANIFEST_PATH)
  console.log(`[seed] Wrote manifest to ${MANIFEST_PATH}`)
}

main().catch((err) => {
  console.error('[seed] FATAL:', err)
  process.exit(1)
})
