import { useActions, useActiveSections, useEditor, useRuntime } from '../../runtimeContext'

/** Chooses where new artwork goes. */
export function TargetSection() {
  const { product } = useRuntime()
  const sections = useActiveSections()
  const sectionId = useEditor((s) => s.sectionId)
  const { selectSection } = useActions()
  return (
    <label className="field">
      <span className="label">Add to panel</span>
      <select
        value={sectionId ?? product.defaultSectionId}
        onChange={(e) => selectSection(e.target.value)}
      >
        {sections.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  )
}
