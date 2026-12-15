import { useState } from 'react'

interface Props {
  label: string
  unit?: string
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (value: number) => void
}

/** Number input that applies valid values while typing and tolerates half-typed ones. */
export function NumberField({ label, unit, value, min = -999, max = 999, step = 0.5, onChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="number-field">
      <span className="label">{label}</span>
      <span className="number-input">
        <input
          type="number"
          step={step}
          min={min}
          max={max}
          value={draft ?? String(Math.round(value * 10) / 10)}
          onChange={(e) => {
            setDraft(e.target.value)
            const next = e.target.valueAsNumber
            if (next >= min && next <= max) onChange(next)
          }}
          onBlur={() => setDraft(null)}
        />
        {unit && <span aria-hidden>{unit}</span>}
      </span>
    </label>
  )
}
