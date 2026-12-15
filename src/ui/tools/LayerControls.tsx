import { BringToFront, Copy, SendToBack, Trash2 } from 'lucide-react'
import type { Layer } from '../../domain/configuration'
import { findSection } from '../../domain/product'
import { layerSize } from '../../rendering/paint'
import { NumberField } from '../NumberField'
import { useActions, useActiveSections, useRuntime } from '../../runtimeContext'

/** Position, size and order: the same for text and images. */
export function LayerControls({ layer }: { layer: Layer }) {
  const { product } = useRuntime()
  const actions = useActions()
  const sections = useActiveSections()
  const section = findSection(product, layer.sectionId)!
  const siblings = sections.filter((s) => s.groupId === section.groupId && s.id !== section.id)
  const { width } = layerSize(layer)

  const resize = (next: number) => {
    const factor = next / width
    actions.updateLayer(
      layer.id,
      layer.type === 'text'
        ? { fontSize: layer.fontSize * factor }
        : { width: layer.width * factor, height: layer.height * factor },
    )
  }

  return (
    <>
      <label className="field">
        <span className="label">Panel</span>
        <select
          value={layer.sectionId}
          onChange={(e) => actions.moveToSection(layer.id, e.target.value)}
        >
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <div className="number-grid">
        <NumberField
          label="X"
          unit="in"
          value={layer.x}
          onChange={(x) => actions.updateLayer(layer.id, { x })}
        />
        <NumberField
          label="Y"
          unit="in"
          value={layer.y}
          onChange={(y) => actions.updateLayer(layer.id, { y })}
        />
        <NumberField label="Width" unit="in" min={1} max={300} value={width} onChange={resize} />
        <NumberField
          label="Rotation"
          unit="°"
          step={5}
          min={-360}
          max={360}
          value={layer.rotation}
          onChange={(rotation) => actions.updateLayer(layer.id, { rotation })}
        />
      </div>
      <div className="button-pair">
        <button
          type="button"
          onClick={() => actions.updateLayer(layer.id, { x: section.width / 2 })}
        >
          Center across
        </button>
        <button type="button" onClick={() => actions.updateLayer(layer.id, { y: section.anchor[1] })}>
          Center down
        </button>
      </div>
      {siblings.length > 0 && (
        <button type="button" className="secondary" onClick={() => actions.repeatLayer(layer.id)}>
          Copy to {product.groups.find((g) => g.id === section.groupId)!.label.toLowerCase()}
        </button>
      )}
      <div className="layer-actions">
        <button
          type="button"
          className="icon-button"
          aria-label="Bring forward"
          title="Bring forward"
          onClick={() => actions.moveLayer(layer.id, 1)}
        >
          <BringToFront size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Send backward"
          title="Send backward"
          onClick={() => actions.moveLayer(layer.id, -1)}
        >
          <SendToBack size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Duplicate"
          title="Duplicate"
          onClick={() => actions.duplicateLayer(layer.id)}
        >
          <Copy size={16} aria-hidden />
        </button>
        <button type="button" className="danger" onClick={() => actions.removeLayer(layer.id)}>
          <Trash2 size={15} aria-hidden /> Delete
        </button>
      </div>
    </>
  )
}
