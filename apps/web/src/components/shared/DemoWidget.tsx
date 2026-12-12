import { Picker } from '../ui/Picker'
import { useState } from 'react'
import { parseUnits } from 'viem'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowRight, ArrowUpRight, ChevronDown, FlaskConical, X } from 'lucide-react'
import { useEnvironment } from '../../theme/EnvironmentProvider'
import { shortAddress } from '../../lib/curve'

export function DemoWidget({ onSwitch, deskExplorer }: {
  onSwitch: () => void
  deskExplorer?: string | null
}) {
  const {
    isDemo, manifest, manifestLoading, explorerUrl, demoAccountAddress: address,
    funding, clearFundingStatus, fundError, fundResult, widgetOpen: open, setWidgetOpen: setOpen,
    disableDemoWallet, resetDemoWallet, fundWallet,
  } = useEnvironment()
  const [selected, setSelected] = useState('')
  const [amount, setAmount] = useState('')
  const [pending, setPending] = useState<'new' | 'disconnect' | null>(null)
  const tokens = manifest?.faucetTokens ?? []
  const token = tokens.find(t => t.address === selected) ?? tokens[0]
  const options = [...tokens]
    .sort((a, b) => Number(!!a.collateralOnly) - Number(!!b.collateralOnly) || a.symbol.localeCompare(b.symbol))
    .map(t => ({
      value: t.address, tokens: [t.address], group: t.collateralOnly ? 'Collateral' : 'Loan tokens',
      label: tokens.some(other => other !== t && other.symbol === t.symbol)
        ? `${t.symbol} · ${shortAddress(t.address)}` : t.symbol,
    }))
  const valid = token && /^(?:\d+|\d*\.\d+)$/.test(amount) &&
    (amount.split('.')[1]?.length ?? 0) <= token.decimals &&
    parseUnits(amount, token.decimals) > 0n

  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) setPending(null)
  }

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger
        className="inline-flex h-10 items-center gap-2 border border-hairline-strong bg-surface px-3 text-[13px] font-medium text-ink transition-colors hover:border-accent data-[state=open]:bg-accent-soft"
      >
        {isDemo && <FlaskConical size={15} aria-hidden="true" />}
        {isDemo ? 'Demo' : 'Base'}
        {isDemo && (fundError || funding) && (
          <span role="status" className={fundError ? 'text-danger' : 'text-ink-secondary'}>
            {fundError ? '!' : '…'}
            <span className="sr-only">{fundError ? 'Funding failed' : 'Sending funds'}</span>
          </span>
        )}
        <ChevronDown size={14} aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-[#050129]/50 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[110] max-h-[90dvh] w-[calc(100%-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto border border-hairline bg-surface p-6 text-sm text-ink shadow-xl">
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-xl font-medium tracking-tight">
              {isDemo ? 'Demo settings' : 'Base Mainnet'}
            </Dialog.Title>
            <Dialog.Close aria-label="Close settings" className="-mr-2 grid size-10 place-items-center text-ink-secondary hover:text-ink">
              <X size={18} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="text-ink-secondary">
            {isDemo ? 'Test funds on a fork of Base.' : 'Transactions on Base use real funds.'}
          </Dialog.Description>

          {isDemo && (
            <div className="mt-5 space-y-4">
              {!token ? (
                <p role="status">{manifestLoading ? 'Preparing the demo…' : 'Custom funding is unavailable on this gateway.'}</p>
              ) : (
                <form className="space-y-3" onSubmit={async event => {
                  event.preventDefault()
                  if (!valid || funding || pending) return
                  if (await fundWallet(token.address, amount)) setAmount('')
                }}>
                  <label htmlFor="demo-amount" className="block text-ink-secondary">Amount</label>
                  <div className="grid gap-2 min-[420px]:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="flex min-w-0 items-center gap-2 border border-hairline bg-canvas px-3 py-1 focus-within:border-accent">
                      <input id="demo-amount" inputMode="decimal" placeholder="0.00" autoComplete="off"
                        className="min-w-0 flex-1 bg-transparent text-2xl font-medium tabular-nums focus:outline-none"
                        disabled={funding} value={amount}
                        onChange={event => setAmount(event.target.value.trim())} />
                      <Picker label="Demo token" className="min-h-10 max-w-[55%] shrink-0"
                        options={options} value={token.address} disabled={funding}
                        onChange={value => { clearFundingStatus(); setSelected(value); setAmount('') }} />
                    </div>
                    <button type="submit" disabled={!valid || funding || !!pending}
                      className="min-h-10 whitespace-nowrap bg-ink px-4 font-medium text-canvas transition-colors hover:bg-accent hover:text-accent-on disabled:opacity-50">
                      {funding ? 'Sending…' : 'Get funds'}
                    </button>
                  </div>
                  {amount && !valid && <p className="text-xs text-danger" role="alert">Enter a positive amount with at most {token.decimals} decimals.</p>}
                  {fundError ? <p role="alert" className="text-danger">{fundError}</p> : fundResult && !amount && (
                    <p role="status" className="text-[13px] text-ink-secondary">
                      Added {fundResult.amount} {fundResult.symbol}{fundResult.gasAdded && ' and demo ETH for gas'}.
                    </p>
                  )}
                </form>
              )}
              {address && (
                <div className="border-t border-hairline pt-4">
                  <div className="flex justify-between gap-2">
                    <span className="text-ink-secondary">Demo wallet</span>
                    <span className="font-medium" title={address}>{shortAddress(address)}</span>
                  </div>
                  {pending ? (
                    <div className="mt-4 space-y-4">
                      <p>You’ll lose access to this wallet and its demo positions.</p>
                      <div className="flex justify-between gap-2">
                        <button className="swiss-btn-secondary" onClick={() => setPending(null)}>Cancel</button>
                        <button className="swiss-btn-primary" disabled={funding} onClick={() => {
                          if (pending === 'new') resetDemoWallet()
                          else disableDemoWallet()
                          setPending(null)
                        }}>
                          {pending === 'new' ? 'New wallet' : 'Disconnect'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 flex justify-between gap-2 text-[13px] text-ink-secondary">
                      <button disabled={funding} className="min-h-10 hover:text-ink disabled:opacity-50" onClick={() => setPending('new')}>New wallet</button>
                      <button disabled={funding} className="min-h-10 hover:text-ink disabled:opacity-50" onClick={() => setPending('disconnect')}>Disconnect</button>
                    </div>
                  )}
                </div>
              )}
              {(explorerUrl || deskExplorer) && (
                <div className="flex flex-wrap gap-4 text-[13px] text-ink-secondary">
                  {explorerUrl && <a className="inline-flex items-center gap-1 hover:text-ink" href={explorerUrl} target="_blank" rel="noreferrer">Otterscan <ArrowUpRight size={14} /></a>}
                  {deskExplorer && deskExplorer !== explorerUrl && <a className="inline-flex items-center gap-1 hover:text-ink" href={deskExplorer} target="_blank" rel="noreferrer">View desk <ArrowUpRight size={14} /></a>}
                </div>
              )}
            </div>
          )}
          <button className="mt-5 flex min-h-11 w-full items-center justify-between border border-accent bg-accent-soft px-4 font-medium transition-colors hover:bg-accent hover:text-accent-on"
            onClick={() => { changeOpen(false); onSwitch() }}>
            {isDemo ? 'Switch to Base Mainnet' : 'Try the demo'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
