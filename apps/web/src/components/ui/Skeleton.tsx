export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse border border-hairline/60 bg-subtle ${className}`}
    />
  )
}

export function KpiStripSkeleton({ columns = 3 }: { columns?: 2 | 3 }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading summary metrics"
      className={`grid grid-cols-1 border border-hairline bg-surface ${
        columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
      }`}
    >
      {Array.from({ length: columns }).map((_, idx) => (
        <div
          key={idx}
          className={`p-6 ${idx < columns - 1 ? 'border-b border-hairline sm:border-b-0 sm:border-r' : ''}`}
        >
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-3 h-8 w-36" />
        </div>
      ))}
    </div>
  )
}

export function DeskCardSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading lending desk"
      className="border border-hairline bg-surface p-6 sm:p-7"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-3 w-48" />
        </div>
        <Skeleton className="h-5 w-16" />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
      </div>
      <div className="mt-6 border-t border-hairline pt-4">
        <Skeleton className="h-11 w-full" />
      </div>
    </div>
  )
}

export function PanelSkeleton({ heightClass = 'h-48', label = 'Loading data' }: { heightClass?: string; label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`border border-hairline bg-surface p-6 ${heightClass}`}
    >
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-4 h-10 w-full" />
      <Skeleton className="mt-3 h-4 w-2/3" />
    </div>
  )
}
