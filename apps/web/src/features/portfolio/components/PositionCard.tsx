import type { ReactNode } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import { ChevronDown } from 'lucide-react'

export function PositionCard({ summary, children, busy }: {
  summary: ReactNode
  children?: ReactNode
  busy?: boolean
}) {
  return (
    <Collapsible.Root asChild>
      <article className="border border-hairline bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
          <div className="min-w-0">{summary}</div>
          {children && (
            <Collapsible.Trigger disabled={busy}
              className="group inline-flex min-h-10 items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink disabled:opacity-60">
              Manage
              <ChevronDown size={16} aria-hidden="true" className="transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
            </Collapsible.Trigger>
          )}
        </div>
        <Collapsible.Content className="mt-5 border-t border-hairline pt-5">
          {children}
        </Collapsible.Content>
      </article>
    </Collapsible.Root>
  )
}
