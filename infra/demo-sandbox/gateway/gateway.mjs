import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseFunding } from './faucet.mjs'
import { existsSync, readFileSync } from 'node:fs'
import {
  createPublicClient,
  createWalletClient,
  http as viemHttp,
  isAddress,
  parseAbi,
  parseEther,
  zeroAddress,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base } from 'viem/chains'
import { validateRpcPayload } from './rpcFilter.mjs'

const ANVIL_URL = process.env.ANVIL_URL || 'http://anvil:8545'
const MANIFEST_PATH = process.env.MANIFEST_PATH || '/data/demo-manifest.json'
const CHAIN_ID = Number(process.env.DEMO_CHAIN_ID || 8453)
const CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS || '*'
const TREASURY_PK =
  process.env.DEMO_TREASURY_PRIVATE_KEY ||
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'

const erc20Abi = parseAbi([
  'function balanceOf(address owner) view returns (uint256)',
  'function transfer(address to, uint256 value) returns (bool)',
])

const chain = { ...base, id: CHAIN_ID }
const treasuryAccount = privateKeyToAccount(TREASURY_PK)
const publicClient = createPublicClient({ chain, transport: viemHttp(ANVIL_URL, { timeout: 20_000 }) })
const treasuryWallet = createWalletClient({
  account: treasuryAccount,
  chain,
  transport: viemHttp(ANVIL_URL, { timeout: 20_000 }),
})

let fundQueue = Promise.resolve()

function corsHeaders(req) {
  const origin = req.headers.origin
  let allowOrigin = '*'
  if (CORS_ALLOWED_ORIGINS !== '*') {
    const allowed = CORS_ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    allowOrigin = origin && allowed.includes(origin) ? origin : allowed[0] || '*'
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  }
}

function sendJson(res, req, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...corsHeaders(req),
  })
  res.end(body)
}

function readJsonBody(req, maxBytes = 512 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('Request payload too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        reject(new Error('Invalid JSON body.'))
      }
    })
    req.on('error', reject)
  })
}

// Refresh on demand without blocking reads or running any fixture transactions.
let refreshing = false
let nextRefresh = 0
function refreshDirectory() {
  if (refreshing || Date.now() < nextRefresh) return
  refreshing = true
  execFile(process.execPath, [fileURLToPath(new URL('./seed.mjs', import.meta.url)), '--refresh-only'],
    { timeout: 300_000 }, error => {
      refreshing = false
      nextRefresh = Date.now() + (error ? 60_000 : 600_000)
      if (error) console.warn('[demo] Directory refresh failed. Keeping the last snapshot.')
    })
}

function readManifest() {
  if (!existsSync(MANIFEST_PATH)) return null
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  } catch {
    return null
  }
}

function enqueueFund(task) {
  const next = fundQueue.then(task, task)
  fundQueue = next.catch(() => {})
  return next
}

// Called inside the funding queue so simultaneous requests share a balance check.
async function ensureGas(recipient, minimum, target) {
  const balance = await publicClient.getBalance({ address: recipient })
  if (balance >= minimum) return false
  const hash = await treasuryWallet.sendTransaction({ to: recipient, value: target - balance, chain })
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success') throw new Error('Gas top-up failed.')
  return true
}

async function handleFund(req, res) {
  let body
  try {
    body = await readJsonBody(req, 16 * 1024)
  } catch (err) {
    return sendJson(res, req, 400, { error: err.message })
  }

  const recipient = typeof body?.address === 'string' ? body.address.trim() : ''
  if (!isAddress(recipient) || recipient.toLowerCase() === zeroAddress) {
    return sendJson(res, req, 400, { error: 'Provide a valid non-zero Ethereum address.' })
  }

  if (body.gasOnly === true && body.tokenAddress === undefined && body.amount === undefined) {
    if (readManifest()?.chainId !== CHAIN_ID) {
      return sendJson(res, req, 503, { error: 'Demo network is not ready.' })
    }
    try {
      const gasAdded = await enqueueFund(() => ensureGas(recipient, parseEther('0.02'), parseEther('0.03')))
      return sendJson(res, req, 200, { ok: true, recipient, chainId: CHAIN_ID, gasAdded })
    } catch {
      return sendJson(res, req, 502, { error: 'Could not add demo gas. Please retry.' })
    }
  }

  const request = parseFunding(readManifest(), body.tokenAddress, body.amount)
  if (!request) return sendJson(res, req, 400, { error: 'Choose a listed token and enter a positive amount with valid decimal precision.' })
  const { token, units } = request

  try {
    const result = await enqueueFund(async () => {
      const balance = await publicClient.readContract({
        address: token.address, abi: erc20Abi, functionName: 'balanceOf', args: [treasuryAccount.address],
      })
      if (balance < units) throw new Error('Insufficient demo funds. Try a smaller amount.')
      const transfer = {
        address: token.address, abi: erc20Abi, functionName: 'transfer', args: [recipient, units],
      }
      const simulation = await publicClient.simulateContract({ ...transfer, account: treasuryAccount })
      if (!simulation.result) throw new Error('Demo token transfer rejected.')
      const needsGas = await ensureGas(recipient, parseEther('0.001'), parseEther('0.01'))
      const hash = await treasuryWallet.writeContract(simulation.request)
      const receipt = await publicClient.waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error('Demo token transfer failed.')
      return { ok: true, recipient, chainId: CHAIN_ID, symbol: token.symbol, amount: body.amount,
        hash, gasAdded: needsGas }
    })

    return sendJson(res, req, 200, result)
  } catch (err) {
    return sendJson(res, req, 502, {
      error: err instanceof Error ? err.message : 'Faucet transfer failed.',
    })
  }
}

async function handleRpcProxy(req, res) {
  let payload
  try {
    payload = await readJsonBody(req)
  } catch (err) {
    return sendJson(res, req, 400, {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: err.message },
    })
  }

  const check = validateRpcPayload(payload)
  if (!check.ok) {
    const id = !Array.isArray(payload) && payload?.id !== undefined ? payload.id : null
    return sendJson(res, req, 403, {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: check.error },
    })
  }

  try {
    const upstream = await fetch(ANVIL_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const text = await upstream.text()
    res.writeHead(upstream.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(req),
    })
    res.end(text)
  } catch {
    const id = !Array.isArray(payload) && payload?.id !== undefined ? payload.id : null
    return sendJson(res, req, 502, {
      jsonrpc: '2.0',
      id,
      error: { code: -32000, message: 'Sandbox RPC node is temporarily unavailable.' },
    })
  }
}

export async function handleGateway(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req))
    res.end()
    return
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

  if (req.method === 'GET' && url.pathname === '/health') {
    try {
      const blockNumber = await publicClient.getBlockNumber()
      const manifest = readManifest()
      return sendJson(res, req, 200, {
        ok: true,
        chainId: CHAIN_ID,
        blockNumber: blockNumber.toString(),
        manifestReady: Boolean(manifest),
        treasury: treasuryAccount.address,
      })
    } catch {
      return sendJson(res, req, 503, { ok: false, error: 'Anvil node unreachable.' })
    }
  }

  if (req.method === 'GET' && url.pathname === '/manifest') {
    const manifest = readManifest()
    if (!manifest) {
      return sendJson(res, req, 503, {
        error: 'Sandbox fixtures are not seeded yet. Run ./seed-demo-sandbox.sh on the host.',
      })
    }
    refreshDirectory()
    return sendJson(res, req, 200, manifest)
  }

  if (req.method === 'POST' && url.pathname === '/fund') {
    return handleFund(req, res)
  }

  if (req.method === 'POST' && (url.pathname === '/' || url.pathname === '/rpc')) {
    return handleRpcProxy(req, res)
  }

  return sendJson(res, req, 404, { error: 'Not found.' })
}
