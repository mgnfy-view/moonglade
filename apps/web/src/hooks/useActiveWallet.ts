import { useCallback } from 'react'
import { useAccount, useSwitchChain, useWalletClient } from 'wagmi'
import { CHAIN } from '../lib/contracts'
import { useEnvironment } from '../theme/EnvironmentProvider'

export function useActiveWallet() {
  const { mode, demoAccountAddress, demoWalletClient } = useEnvironment()
  const wagmiAccount = useAccount()
  const { data: wagmiWallet } = useWalletClient()
  const { switchChainAsync: wagmiSwitchChainAsync } = useSwitchChain()

  const usingDemoWallet = mode === 'demo' && Boolean(demoAccountAddress && demoWalletClient)

  const demoSwitchChainAsync = useCallback(async () => ({ id: CHAIN.id }), [])

  if (usingDemoWallet) {
    return {
      address: demoAccountAddress,
      chainId: CHAIN.id,
      isConnected: true,
      wallet: demoWalletClient,
      isDemoWallet: true,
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
