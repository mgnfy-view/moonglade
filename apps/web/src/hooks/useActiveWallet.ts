import { useCallback } from 'react'
import { useAccount, useSwitchChain, useWalletClient } from 'wagmi'
import { CHAIN } from '../lib/contracts'
import { useEnvironment } from '../theme/EnvironmentProvider'

export function useActiveWallet() {
  const { mode, demoAccountAddress, demoWalletClient } = useEnvironment()
  const wagmiAccount = useAccount()
  const { data: wagmiWallet } = useWalletClient()
  const { switchChainAsync: wagmiSwitchChainAsync } = useSwitchChain()

  const demoSwitchChainAsync = useCallback(async () => ({ id: CHAIN.id }), [])

  if (mode === 'demo') {
    return {
      address: demoAccountAddress,
      chainId: CHAIN.id,
      isConnected: Boolean(demoAccountAddress && demoWalletClient),
      wallet: demoWalletClient,
      isDemoWallet: Boolean(demoWalletClient),
      switchChainAsync: demoSwitchChainAsync,
    }
  }

  return {
    address: wagmiAccount.address,
    chainId: wagmiAccount.chainId,
    isConnected: wagmiAccount.isConnected,
    wallet: wagmiWallet,
    isDemoWallet: false,
    switchChainAsync: wagmiSwitchChainAsync,
  }
}
