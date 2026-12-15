import { Check } from 'lucide-react'
import { useState } from 'react'
import type { SectionColor } from '../../domain/configuration'
import { ColorField } from '../ColorField'
import { useActions, useActiveSections, useEditor, useRuntime } from '../../runtimeContext'

const ALL = 'all'

export function BackgroundPanel() {
  const { product } = useRuntime()
  const { setColor, selectSection } = useActions()
  const active = useActiveSections()
  const sectionId = useEditor((s) => s.sectionId)
  const colors = useEditor((s) => s.doc.sections)
  const [scope, setScope] = useState(ALL)

  // A selected section always wins. Without one, the colour goes to a whole group.
  const target = sectionId ?? scope
  const sections = active.filter(
    (s) => target === ALL || s.id === target || `group:${s.groupId}` === target,
  )
  const targets = sections.length ? sections : active
  const first = colors[targets[0].id].color
  const mixed = targets.some((s) => colors[s.id].color.hex !== first.hex)
  const groups = product.groups.filter(
    (g) => active.filter((s) => s.groupId === g.id).length > 1,
  )
  const apply = (color: SectionColor) =>
    setColor(
      targets.map((s) => s.id),
      color,
    )

  return (
    <>
      <label className="field">
        <span className="label">Part to color</span>
        <select
          value={sections.length ? target : ALL}
          onChange={(e) => {
            const { value } = e.target
            const isSection = active.some((s) => s.id === value)
            setScope(isSection ? ALL : value)
            selectSection(isSection ? value : null)
          }}
        >
          <option value={ALL}>All parts</option>
          <optgroup label="Groups">
            {groups.map((g) => (
              <option key={g.id} value={`group:${g.id}`}>
                {g.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Single panels">
            {active.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div className="swatches" role="group" aria-label="Swatches">
        {product.swatches.map((swatch) => {
          const selected = !mixed && first.hex === swatch.hex
          return (
            <button
              key={swatch.hex}
              type="button"
              aria-pressed={selected}
              onClick={() => apply({ ...swatch, source: 'swatch' })}
            >
              <span className="swatch" style={{ background: swatch.hex }}>
                {selected && <Check size={14} aria-hidden />}
              </span>
              {swatch.name}
            </button>
          )
        })}
      </div>
      <ColorField
        label="Pantone or hex"
        value={first.hex}
        display={mixed ? 'Mixed' : first.name}
        hint="For example 185 C or #E4002B. Press Enter to apply. Screen colors are approximate."
        onChange={apply}
      />
    </>
  )
}
