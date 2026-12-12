import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Check, ChevronDown, X } from 'lucide-react'
import type { Address } from 'viem'
import { TokenIcon } from '../shared/TokenIcon'

type Choice = {
  value: string
  label: string
  group?: string
  tokens?: Address[]
  keywords?: string
}

function ChoiceLabel({ item }: { item: Choice }) {
  return (
    <>
      {item.tokens?.length ? (
        <span className="inline-flex shrink-0 -space-x-1">
          {item.tokens.slice(0, 3).map((address, i) => (
            <TokenIcon key={i} address={address} />
          ))}
        </span>
      ) : null}
      <span className="min-w-0 truncate" title={item.label}>{item.label}</span>
    </>
  )
}

export function Picker({ id, label, value, options, onChange, disabled, className = '', placeholder = 'Choose', hint }: {
  id?: string
  label: string
  value: string
  options: Choice[]
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  placeholder?: string
  hint?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = options.find(item => item.value === value)
  const words = query.toLowerCase().trim().split(/\s+/)
  const matches = query ? options.filter(item => {
    const text = [item.label, item.group, item.value, item.keywords, ...(item.tokens ?? [])].join(' ').toLowerCase()
    return words.every(word => text.includes(word))
  }) : options

  return (
    <Dialog.Root open={open} onOpenChange={next => { setOpen(next); setQuery('') }}>
      <Dialog.Trigger id={id} disabled={disabled || !options.length}
        aria-label={label + ' — ' + (selected?.label ?? placeholder)}
        className={`inline-flex min-w-0 items-center gap-2 text-left font-medium text-ink transition-colors hover:text-accent disabled:opacity-60 ${className}`}>
        {selected ? <ChoiceLabel item={selected} /> : <span className="truncate">{placeholder}</span>}
        <ChevronDown size={15} className="ml-auto shrink-0" aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[120] bg-[#050129]/55 backdrop-blur-[2px]" />
        <Dialog.Content aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[130] flex max-h-[82dvh] w-[calc(100%-2rem)] max-w-[448px] -translate-x-1/2 -translate-y-1/2 flex-col border border-hairline-strong bg-surface text-ink shadow-xl"
          onKeyDown={event => {
            if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
            const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-choice]'))
            if (!buttons.length) return
            event.preventDefault()
            const index = buttons.indexOf(event.target as HTMLButtonElement)
            const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : index <= 0 ? buttons.length - 1 : index - 1
            buttons[next].focus()
          }}>
          <div className="flex items-center justify-between px-5 pb-3 pt-4">
            <Dialog.Title className="text-lg font-medium tracking-tight">{label}</Dialog.Title>
            <Dialog.Close aria-label="Close picker" className="-mr-2 grid size-10 place-items-center text-ink-secondary hover:text-ink">
              <X size={18} aria-hidden="true" />
            </Dialog.Close>
          </div>
          {options.length > 8 && (
            <input type="search" aria-label={`Search ${label}`} placeholder="Search by name or address"
              className="mx-5 mb-4 min-h-11 shrink-0 border border-hairline bg-canvas px-3 text-sm"
              value={query} onChange={event => setQuery(event.target.value)} />
          )}
          <div className="overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:var(--text-muted)_transparent] border-t border-hairline py-2 text-sm">
            {matches.map((item, i) => (
              <div key={item.value}>
                {item.group && item.group !== matches[i - 1]?.group && (
                  <div className="px-5 pb-1 pt-3 text-xs text-ink-muted">{item.group}</div>
                )}
                <button type="button" data-choice="" aria-pressed={item.value === value}
                  className="flex min-h-12 w-full items-center gap-3 px-5 py-2 text-left hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:outline-offset-[-3px] aria-pressed:bg-accent-soft"
                  onClick={() => {
                    setOpen(false)
                    setQuery('')
                    if (item.value !== value) onChange(item.value)
                  }}>
                  <ChoiceLabel item={item} />
                  {item.value === value && <Check size={16} className="ml-auto shrink-0" aria-hidden="true" />}
                </button>
              </div>
            ))}
            {!matches.length && <p className="p-5 text-ink-secondary">No matches</p>}
          </div>
          {hint && <p className="border-t border-hairline px-5 py-4 text-[13px] text-ink-secondary">{hint}</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
