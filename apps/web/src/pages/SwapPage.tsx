import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { isAddress, isAddressEqual, type Address } from 'viem'
import { PanelSkeleton } from '../components/ui/Skeleton'
import { SwapTicket } from '../features/desks/components/SwapTicket'
import { useActiveWallet } from '../hooks/useActiveWallet'
import { discoverAllDesks } from '../lib/desks'
import { queryKeys } from '../lib/queryKeys'

export default function SwapPage() {
  const { hookAddress } = useParams()
  const [params] = useSearchParams()
  const { address } = useActiveWallet()
  const discovery = useQuery({
    queryKey: queryKeys.desks.all(),
    queryFn: discoverAllDesks,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  })
  const desks = discovery.data?.desks ?? []
  const requested = hookAddress ?? params.get('desk')
  const [initialDesk, setInitialDesk] = useState<Address>()
  // Pin the first selection. Background discovery must never reroute a trade.
  if (!requested && !initialDesk && desks.length) {
    const open = desks.filter(d => d.desk.open)
    const candidates = open.filter(d => !address || !isAddressEqual(d.maker, address))
    const first = candidates.sort((a, b) =>
      a.desk.maturity - b.desk.maturity || a.desk.feeBps - b.desk.feeBps
    )[0] ?? open[0] ?? desks[0]
    setInitialDesk(first.hookAddress)
  }

  const selected = requested ?? initialDesk
  const incomplete = discovery.isError || discovery.isPaused || discovery.data?.history.warning || discovery.data?.failed.length
  const invalid = requested !== null && !isAddress(requested)
  return (
    <main className="mx-auto w-full max-w-[560px] px-4 py-7 sm:px-6 sm:py-12">
      <h1 className="sr-only">Swap</h1>
      {invalid ? (
        <p role="alert">Invalid desk address. <Link className="text-link" to="/swap">Choose a market</Link></p>
      ) : selected && isAddress(selected) ? (
        <SwapTicket key={selected} hookAddress={selected} desks={desks} />
      ) : discovery.isLoading ? (
        <PanelSkeleton heightClass="h-80" label="Loading markets" />
      ) : (
        <section className="border border-hairline bg-surface p-6">
          <h2 className="text-xl font-medium">{incomplete ? 'Markets unavailable' : 'No markets found'}</h2>
          <button className="swiss-btn-secondary mt-4" type="button" onClick={() => void discovery.refetch()}>Refresh</button>
          <Link className="ml-4 text-link" to="/maker">Import a desk</Link>
        </section>
      )}
      {selected && !!incomplete && (
        <p role="status" className="mt-4 text-sm text-ink-secondary">
          Some markets could not be loaded. <button className="text-link" type="button" onClick={() => void discovery.refetch()}>Retry</button>
        </p>
      )}
    </main>
  )
}
