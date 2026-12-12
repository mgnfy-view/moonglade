export function DeskField({
  id, label, value, onChange, unit, inputMode = 'decimal',
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  unit?: string
  inputMode?: 'numeric' | 'decimal'
}) {
  return (
    <label htmlFor={id} className="block min-w-0 text-[13px] font-medium text-ink-secondary">
      <span>{label}</span>
      <span className="mt-2 flex min-w-0 items-center gap-2 border border-hairline bg-canvas px-3 focus-within:border-ink">
        <input
          id={id}
          type="text"
          inputMode={inputMode}
          value={value}
          onChange={event => onChange(event.target.value)}
          className="h-12 w-0 min-w-0 flex-1 bg-transparent text-left text-xl font-medium text-ink tabular-nums outline-none"
        />
        {unit && <span className="text-[13px] text-ink-secondary">{unit}</span>}
      </span>
    </label>
  )
}
