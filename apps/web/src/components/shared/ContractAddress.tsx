import type { Address } from 'viem'
import { explorerAddressUrl } from '../../lib/contracts'
import { shortAddress } from '../../lib/curve'

export function ContractAddress({ address }: { address: Address }) {
  const url = explorerAddressUrl(address)
  if (!url) return <code title={address}>{shortAddress(address)}</code>

  return (
    <a href={url} target="_blank" rel="noreferrer" title={address} className="font-mono text-link">
      {shortAddress(address)} ↗
    </a>
  )
}
