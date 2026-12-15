import { useId, useState } from 'react'
import { parseColor } from '../domain/color'
import type { SectionColor } from '../domain/configuration'

interface Props {
  label: string
  value: string
  display: string
  hint?: string
  onChange: (color: SectionColor) => void
}

/** Colour picker plus a text input that understands hex and Pantone codes. */
export function ColorField({ label, value, display, hint, onChange }: Props) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)

  function commit() {
    if (draft === null) return
    const color = parseColor(draft)
    setInvalid(!color)
    if (!color) return
    setDraft(null)
    onChange(color)
  }

  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="color-field">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value}
          onChange={(e) => {
            setDraft(null)
            setInvalid(false)
            onChange(parseColor(e.target.value)!)
          }}
        />
        <input
          id={id}
          type="text"
          className="mono"
          spellCheck={false}
          aria-invalid={invalid}
          value={draft ?? display}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
      </div>
      {invalid ? (
        <p className="error" role="alert">
          This color is not known. Try a hex code such as #E4002B.
        </p>
      ) : (
        hint && <p className="hint">{hint}</p>
      )}
    </div>
  )
}
