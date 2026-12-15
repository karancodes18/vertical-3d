import type { CSSProperties } from 'react'
import { useActiveSections, useEditor } from '../runtimeContext'

/** Soft light in the colors of the design. It gives the glass something to bend. */
export function Ambient() {
  const sections = useActiveSections()
  const colors = useEditor((s) => s.doc.sections)
  const distinct = [...new Set(sections.map((s) => colors[s.id].color.hex))]
  const pick = (i: number) => distinct[i % distinct.length]
  return (
    <div
      className="ambient"
      aria-hidden
      style={{ '--glow-a': pick(0), '--glow-b': pick(1), '--glow-c': pick(2) } as CSSProperties}
    />
  )
}
