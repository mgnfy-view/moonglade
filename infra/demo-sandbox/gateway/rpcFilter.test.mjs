import test from 'node:test'
import assert from 'node:assert/strict'
import { isAllowedRpcMethod, validateRpcPayload } from './rpcFilter.mjs'

test('allows standard wallet & Otterscan RPC methods', () => {
  for (const method of [
    'eth_chainId',
    'eth_blockNumber',
    'eth_call',
    'eth_estimateGas',
    'eth_getBalance',
    'eth_getLogs',
    'eth_sendRawTransaction',
    'net_version',
    'ots_getApiLevel',
    'ots_traceTransaction',
    'trace_transaction',
  ]) {
    assert.equal(isAllowedRpcMethod(method), true, `Expected ${method} to be allowed`)
  }
})

test('blocks all Anvil, EVM, debug, and unlocked signer methods', () => {
  for (const method of [
    'anvil_setBalance',
    'anvil_dealERC20',
    'anvil_setERC20Balance',
    'anvil_impersonateAccount',
    'evm_increaseTime',
    'evm_setNextBlockTimestamp',
    'evm_mine',
    'hardhat_setStorageAt',
    'debug_traceTransaction',
    'personal_unlockAccount',
    'admin_addPeer',
    'eth_accounts',
    'eth_sendTransaction',
    'eth_sign',
  ]) {
    assert.equal(isAllowedRpcMethod(method), false, `Expected ${method} to be blocked`)
  }
})

test('validates JSON-RPC batches and rejects mixed batches', () => {
  assert.equal(
    validateRpcPayload([
      { jsonrpc: '2.0', id: 1, method: 'eth_chainId' },
      { jsonrpc: '2.0', id: 2, method: 'eth_blockNumber' },
    ]).ok,
    true,
  )

  const badBatch = validateRpcPayload([
    { jsonrpc: '2.0', id: 1, method: 'eth_chainId' },
    { jsonrpc: '2.0', id: 2, method: 'anvil_setBalance' },
  ])
  assert.equal(badBatch.ok, false)
})
