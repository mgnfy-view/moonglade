import http from 'node:http'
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

const PORT = Number(process.env.PORT || 8787)
const ANVIL_URL = process.env.ANVIL_URL || 'http://anvil:8545'
const MANIFEST_PATH = process.env.MANIFEST_PATH || '/data/demo-manifest.json'
const CHAIN_ID = Number(process.env.DEMO_CHAIN_ID || 8453)
const FUND_COOLDOWN_MS = Number(process.env.FUND_COOLDOWN_MS || 60_000)
const CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS || '*'
const TREASURY_PK =
  process.env.DEMO_TREASURY_PRIVATE_KEY ||
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'

const CONTRACTS = {
  usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  weth: '0x4200000000000000000000000000000000000006',
}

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

const rateLimits = new Map()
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

function sendJson(res, req, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...corsHeaders(req),
    ...extraHeaders,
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

function readManifest() {
  if (!existsSync(MANIFEST_PATH)) return null
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  } catch {
    return null
  }
}

function clientIp(req) {
  const xff = req.headers['x-forwarded-for']
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim()
  }
  return req.socket?.remoteAddress || 'unknown'
}

function enqueueFund(task) {
  const next = fundQueue.then(task, task)
  fundQueue = next.catch(() => {})
  return next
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

  const now = Date.now()
  const addrKey = `addr:${recipient.toLowerCase()}`
  const ipKey = `ip:${clientIp(req)}`
  const lastAddr = rateLimits.get(addrKey) || 0
  const lastIp = rateLimits.get(ipKey) || 0
  const retryMs = Math.max(0, FUND_COOLDOWN_MS - (now - Math.max(lastAddr, lastIp)))

  if (retryMs > 0) {
    const retryAfterSeconds = Math.ceil(retryMs / 1000)
    return sendJson(
      res,
      req,
      429,
      {
        error: `Faucet cooldown active. Try again in ${retryAfterSeconds}s.`,
        retryAfterSeconds,
      },
      { 'Retry-After': String(retryAfterSeconds) },
    )
  }

  rateLimits.set(addrKey, now)
  rateLimits.set(ipKey, now)

  try {
    const result = await enqueueFund(async () => {
      const manifest = readManifest()
      const txHashes = []

      const ethHash = await treasuryWallet.sendTransaction({
        to: recipient,
        value: parseEther('0.1'),
        chain,
      })
      await publicClient.waitForTransactionReceipt({ hash: ethHash })
      txHashes.push({ asset: 'ETH', amount: '0.1', hash: ethHash })

      const usdcHash = await treasuryWallet.writeContract({
        address: CONTRACTS.usdc,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [recipient, 10_000n * 10n ** 6n],
        chain,
      })
      await publicClient.waitForTransactionReceipt({ hash: usdcHash })
      txHashes.push({ asset: 'USDC', amount: '10000', hash: usdcHash })

      const wethHash = await treasuryWallet.writeContract({
        address: CONTRACTS.weth,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [recipient, 5n * 10n ** 18n],
        chain,
      })
      await publicClient.waitForTransactionReceipt({ hash: wethHash })
      txHashes.push({ asset: 'WETH', amount: '5', hash: wethHash })

      let maturedNoteSent = '0'
      const noteBAddress = manifest?.noteB?.note
      if (noteBAddress && isAddress(noteBAddress)) {
        const noteBal = await publicClient.readContract({
          address: noteBAddress,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [treasuryAccount.address],
        })
        const tranche = 1_000n * 10n ** 6n
        if (noteBal >= tranche) {
          const noteHash = await treasuryWallet.writeContract({
            address: noteBAddress,
            abi: erc20Abi,
            functionName: 'transfer',
            args: [recipient, tranche],
            chain,
          })
          await publicClient.waitForTransactionReceipt({ hash: noteHash })
          txHashes.push({ asset: manifest.noteB.symbol || 'mgNOTE', amount: '1000', hash: noteHash })
          maturedNoteSent = '1000'
        }
      }

      return {
        ok: true,
        recipient,
        chainId: CHAIN_ID,
        amounts: {
          eth: '0.1',
          usdc: '10000',
          weth: '5',
          maturedNote: maturedNoteSent,
        },
        maturedNoteAddress: noteBAddress || null,
        maturedMarketId: manifest?.noteB?.marketId || null,
        txHashes,
      }
    })

    return sendJson(res, req, 200, result)
  } catch (err) {
    // Allow immediate retry if funding failed unexpectedly
    rateLimits.delete(addrKey)
    rateLimits.delete(ipKey)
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

const server = http.createServer(async (req, res) => {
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
    return sendJson(res, req, 200, manifest)
  }

  if (req.method === 'POST' && url.pathname === '/fund') {
    return handleFund(req, res)
  }

  if (req.method === 'POST' && (url.pathname === '/' || url.pathname === '/rpc')) {
    return handleRpcProxy(req, res)
  }

  return sendJson(res, req, 404, { error: 'Not found.' })
})

server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
  console.log(`[gateway] Moonglade demo RPC + Faucet listening on :${PORT}`)
})
