const BLOCKED_PREFIXES = [
  'anvil_',
  'evm_',
  'hardhat_',
  'debug_',
  'personal_',
  'admin_',
  'miner_',
  'txpool_',
  'testing_',
]

const BLOCKED_EXACT = new Set([
  'eth_accounts',
  'eth_coinbase',
  'eth_sign',
  'eth_signTransaction',
  'eth_signTypedData',
  'eth_signTypedData_v3',
  'eth_signTypedData_v4',
  'eth_sendTransaction',
  'eth_compileLLL',
  'eth_compileSolidity',
  'eth_compileSerpent',
  'eth_getCompilers',
  'eth_newFilter',
  'eth_newBlockFilter',
  'eth_newPendingTransactionFilter',
  'eth_uninstallFilter',
  'eth_getFilterChanges',
  'eth_getFilterLogs',
  'eth_submitWork',
  'eth_submitHashrate',
])

const ALLOWED_EXACT = new Set([
  'eth_blockNumber',
  'eth_call',
  'eth_chainId',
  'eth_estimateGas',
  'eth_feeHistory',
  'eth_gasPrice',
  'eth_maxPriorityFeePerGas',
  'eth_blobBaseFee',
  'eth_getBalance',
  'eth_getBlockByHash',
  'eth_getBlockByNumber',
  'eth_getBlockReceipts',
  'eth_getBlockTransactionCountByHash',
  'eth_getBlockTransactionCountByNumber',
  'eth_getCode',
  'eth_getLogs',
  'eth_getProof',
  'eth_getStorageAt',
  'eth_getTransactionByBlockHashAndIndex',
  'eth_getTransactionByBlockNumberAndIndex',
  'eth_getTransactionByHash',
  'eth_getTransactionCount',
  'eth_getTransactionReceipt',
  'eth_protocolVersion',
  'eth_sendRawTransaction',
  'eth_syncing',
  'net_listening',
  'net_peerCount',
  'net_version',
  'web3_clientVersion',
  'web3_sha3',
  'erigon_forks',
  'erigon_getBlockByTimestamp',
  'erigon_getHeaderByHash',
  'erigon_getHeaderByNumber',
  'trace_block',
  'trace_call',
  'trace_filter',
  'trace_transaction',
])

export function isAllowedRpcMethod(method) {
  if (typeof method !== 'string' || !method.length) return false
  const normalized = method.trim()
  if (BLOCKED_EXACT.has(normalized)) return false
  for (const prefix of BLOCKED_PREFIXES) {
    if (normalized.startsWith(prefix)) return false
  }
  if (normalized.startsWith('ots_')) return true
  return ALLOWED_EXACT.has(normalized)
}

export function validateRpcPayload(payload) {
  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > 50) {
      return { ok: false, error: 'RPC batch must contain between 1 and 50 calls.' }
    }
    for (const item of payload) {
      if (!item || typeof item !== 'object' || !isAllowedRpcMethod(item.method)) {
        return {
          ok: false,
          error: `Method not allowed on public sandbox RPC: ${String(item?.method ?? 'unknown')}`,
        }
      }
    }
    return { ok: true }
  }

  if (!payload || typeof payload !== 'object' || !isAllowedRpcMethod(payload.method)) {
    return {
      ok: false,
      error: `Method not allowed on public sandbox RPC: ${String(payload?.method ?? 'unknown')}`,
    }
  }
  return { ok: true }
}
