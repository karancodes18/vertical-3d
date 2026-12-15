import type { CSSProperties } from 'react'

interface Props<T extends string> {
  label: string
  options: readonly { id: T; label: string }[]
  value: T
  onChange: (value: T) => void
}

/** Choice between a few views. The highlight slides to the selected one. */
export function Segmented<T extends string>({ label, options, value, onChange }: Props<T>) {
  const index = options.findIndex((o) => o.id === value)
  return (
    <div
      className="segmented"
      role="group"
      aria-label={label}
      style={{ '--count': options.length, '--index': Math.max(0, index) } as CSSProperties}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
