import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { parseAbiItem } from 'viem'
import { publicClient } from '../../lib/client'
import { CHAIN, CONTRACTS, LOCAL_FORK, explorerTxUrl } from '../../lib/contracts'
import { shortAddress } from '../../lib/curve'
import type { DeskSnapshot } from '../../lib/desks'
import { discoveryStart, type DeskHistory } from '../../lib/discovery'
import { useEnvironment } from '../../theme/EnvironmentProvider'

const configured = parseAbiItem('event StrategyConfigured(bytes32 indexed strategy)')
const deactivated = parseAbiItem('event StrategyDeactivated(bytes32 indexed strategy)')
const repaid = parseAbiItem('event Repay(address indexed caller, bytes32 indexed id, uint256 units, address indexed onBehalf, address payer)')

export function DeskActivity({desk, history}: {desk:DeskSnapshot; history?:DeskHistory}) {
  const { mode: envMode } = useEnvironment()
  const [before, setBefore] = useState<number>()
  const end = Math.min(before ?? Number(desk.blockNumber), Number(desk.blockNumber))
  const start = Math.max(discoveryStart, end - 1999)
  const events = useQuery({
    queryKey: ['desk-activity', envMode, CHAIN.id, desk.hookAddress, start, end, history?.low, history?.high],
    queryFn: async () => {
      if (end < start) return []
      const range = {fromBlock:BigInt(start),toBlock:BigInt(end),strict:true} as const
      const [changes, repayments] = await Promise.all([
        publicClient.getLogs({...range,address:desk.hookAddress,events:[configured,deactivated]}),
        publicClient.getLogs({...range,address:CONTRACTS.midnight,event:repaid,args:{id:desk.marketId,onBehalf:desk.maker}}),
      ])
      const strategies = new Set(history?.events.filter(e => e.hook?.toLowerCase() === desk.hookAddress.toLowerCase()).map(e => e.strategy))
      strategies.add(desk.strategyHash)
      for (const log of changes) strategies.add(log.args.strategy)
      const indexed = history?.events.filter(e => e.block >= start && e.block <= end &&
        strategies.has(e.strategy) && e.maker.toLowerCase() === desk.maker.toLowerCase()) ?? []
      return [
        ...indexed,
        ...changes.map(l => ({kind:l.eventName === 'StrategyConfigured' ? 'Configured' : 'Deactivated',strategy:l.args.strategy,block:Number(l.blockNumber),index:l.logIndex,tx:l.transactionHash})),
        ...repayments.map(l => ({kind:'Shared market debt repaid',strategy:undefined,block:Number(l.blockNumber),index:l.logIndex,tx:l.transactionHash})),
      ].sort((a,b)=> b.block-a.block || b.index-a.index)
    },
    retry:false,
  })
  return <section className="mt-8 border-t border-hairline py-5">
    <h2 className="text-lg">Confirmed desk activity</h2>
    <p className="text-xs text-ink-muted">Blocks {start.toLocaleString()}–{end.toLocaleString()}</p>
    {history?.warning && <p role="status">{history.warning}</p>}
    {events.isPending ? <p>Reading activity…</p> : events.isError ? <button type="button" onClick={()=>events.refetch()}>Activity unavailable · Retry</button> :
      events.data.length ? <ul>{events.data.map(e=><li key={e.tx+e.index} className="flex flex-wrap gap-3 py-2 text-sm">
        <span>{e.kind}</span><span>Block {e.block}</span>{e.strategy && <span title={e.strategy}>Strategy {shortAddress(e.strategy)}</span>}
        {LOCAL_FORK ? <code title={e.tx}>{shortAddress(e.tx)}</code> : <a href={explorerTxUrl(e.tx)} target="_blank" rel="noreferrer" className="text-link">Transaction ↗</a>}
      </li>)}</ul> : <p>No confirmed activity in these blocks.</p>}
    <div className="mt-3 flex gap-3">{start > discoveryStart && <button type="button" className="text-link" onClick={()=>setBefore(start-1)}>Earlier blocks</button>}
      {before !== undefined && <button type="button" className="text-link" onClick={()=>setBefore(undefined)}>Latest</button>}</div>
  </section>
}
