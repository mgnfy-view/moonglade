import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseFunding } from './faucet.mjs'
import { existsSync, readFileSync } from 'node:fs'
import {
  createPublicClient,
  erc20Abi,
  maxUint256,
  toHex,
  http as viemHttp,
  isAddress,
  parseEther,
  zeroAddress,
} from 'viem'
import { base } from 'viem/chains'
import { validateRpcPayload } from './rpcFilter.mjs'

const ANVIL_URL = process.env.ANVIL_URL || 'http://anvil:8545'
const MANIFEST_PATH = process.env.MANIFEST_PATH || '/data/demo-manifest.json'
const CHAIN_ID = Number(process.env.DEMO_CHAIN_ID || 8453)
const CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS || '*'
const publicClient = createPublicClient({
  chain: { ...base, id: CHAIN_ID },
  transport: viemHttp(ANVIL_URL, { timeout: 20_000, retryCount: 0 }),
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

async function assertFork(manifest) {
  const info = await publicClient.request({ method: 'anvil_nodeInfo', params: [] })
  const block = Number(info.forkConfig?.forkBlockNumber)
  if (!Number.isSafeInteger(block) || block <= 0 || block !== manifest.forkBlock ||
      await publicClient.getChainId() !== CHAIN_ID) {
    throw new Error('Unexpected demo fork.')
  }
}

async function ensureGas(recipient, minimum, target) {
  if (await publicClient.getBalance({ address: recipient }) >= minimum) return false
  await publicClient.request({ method: 'anvil_setBalance', params: [recipient, toHex(target)] })
  if (await publicClient.getBalance({ address: recipient }) < target) throw new Error('Gas top-up failed.')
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

  const manifest = readManifest()
  if (manifest?.chainId !== CHAIN_ID || !manifest.forkBlock) {
    return sendJson(res, req, 503, { error: 'Demo network is not ready.' })
  }
  const gasOnly = body.gasOnly === true
  const request = parseFunding(manifest, body.tokenAddress, body.amount)
  if (gasOnly ? body.tokenAddress !== undefined || body.amount !== undefined : !request) {
    return sendJson(res, req, 400, { error: 'Choose a listed token and enter a positive amount with valid decimal precision.' })
  }

  try {
    // Serialize read/modify/write: Anvil sets an absolute balance, even for repeated requests.
    const result = await enqueueFund(async () => {
      await assertFork(manifest)
      const baseResult = { ok: true, recipient, chainId: CHAIN_ID }
      if (gasOnly) {
        const gasAdded = await ensureGas(recipient, parseEther('0.02'), parseEther('0.03'))
        return { ...baseResult, gasAdded }
      }

      const { token, units } = request
      const balance = () => publicClient.readContract({
        address: token.address, abi: erc20Abi, functionName: 'balanceOf', args: [recipient],
      })
      const target = await balance() + units
      if (target > maxUint256) return { error: 'The resulting token balance exceeds uint256.' }
      const gasAdded = await ensureGas(recipient, parseEther('0.001'), parseEther('0.01'))
      try {
        await publicClient.request({
          method: 'anvil_dealERC20', params: [recipient, token.address, toHex(target)],
        })
      } catch (err) {
        if (err.details?.includes('no slot found')) {
          return { error: 'Anvil cannot set balances for this token. Choose another token.' }
        }
        throw err
      }
      if (await balance() !== target) throw new Error('Token balance mismatch.')
      return { ...baseResult, symbol: token.symbol, amount: body.amount, gasAdded }
    })
    return sendJson(res, req, result.error ? 422 : 200, result)
  } catch {
    return sendJson(res, req, 502, { error: 'Could not verify demo funding. Check your balance before retrying.' })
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
