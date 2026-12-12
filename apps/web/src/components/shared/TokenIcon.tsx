import type { Address } from 'viem'
import { CONTRACTS } from '../../lib/contracts'

const artwork = import.meta.glob<string>('../../assets/tokens/*', { eager: true, query: '?url', import: 'default' })
const byAddress = new Map(Object.entries(artwork).map(([path, url]) => [path.split('/').pop()!.split('.')[0], url]))

export function TokenIcon({address, canonicalNote = false}: {address: Address; canonicalNote?: boolean}) {
  const key = address.toLowerCase()
  const local = key === CONTRACTS.usdc.toLowerCase() ? 'usdc'
    : key === CONTRACTS.weth.toLowerCase() ? 'weth'
    : canonicalNote || key === CONTRACTS.note.toLowerCase() ? 'mgnote' : null
  const src = local ? `/tokens/${local}-64.png` : byAddress.get(key)
  if (!src) return <span aria-hidden="true" className="inline-grid size-6 shrink-0 place-items-center rounded-full border border-hairline text-xs">◇</span>
  return <img alt="" width="24" height="24" className="inline-block size-6 shrink-0 rounded-full object-contain align-middle"
    src={src} srcSet={local ? `/tokens/${local}-128.png 2x, /tokens/${local}-256.png 3x` : undefined}/>
}
