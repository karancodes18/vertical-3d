import { Type } from 'lucide-react'
import type { TextLayer } from '../../domain/configuration'
import { fonts } from '../../rendering/fonts'
import { ColorField } from '../ColorField'
import { useActions, useSelectedLayer } from '../../runtimeContext'
import { LayerControls } from './LayerControls'
import { TargetSection } from './TargetSection'

export function TextPanel() {
  const { addText } = useActions()
  const layer = useSelectedLayer()
  return (
    <>
      <button type="button" className="primary" onClick={addText}>
        <Type size={16} aria-hidden /> Add text
      </button>
      {layer?.type === 'text' ? <TextControls layer={layer} /> : <TargetSection />}
    </>
  )
}

function TextControls({ layer }: { layer: TextLayer }) {
  const { updateLayer } = useActions()
  return (
    <>
      <label className="field">
        <span className="label">Text</span>
        <textarea
          rows={2}
          maxLength={500}
          value={layer.text}
          onChange={(e) => updateLayer(layer.id, { text: e.target.value })}
        />
      </label>
      <label className="field">
        <span className="label">Font</span>
        <select
          value={layer.fontId}
          onChange={(e) => updateLayer(layer.id, { fontId: e.target.value })}
        >
          {fonts.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <div className="button-pair">
        <button
          type="button"
          aria-pressed={layer.bold}
          onClick={() => updateLayer(layer.id, { bold: !layer.bold })}
        >
          <b>Bold</b>
        </button>
        <button
          type="button"
          aria-pressed={layer.italic}
          onClick={() => updateLayer(layer.id, { italic: !layer.italic })}
        >
          <i>Italic</i>
        </button>
      </div>
      <ColorField
        label="Text color"
        value={layer.color}
        display={layer.color.toUpperCase()}
        onChange={(color) => updateLayer(layer.id, { color: color.hex })}
      />
      <LayerControls layer={layer} />
    </>
  )
}
