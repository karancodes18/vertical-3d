import { Image, Type } from 'lucide-react'
import { useActions, useActiveSections, useEditor } from '../../runtimeContext'

export function LayersPanel() {
  const { selectLayer, reset } = useActions()
  const sections = useActiveSections()
  const layers = useEditor((s) => s.doc.layers)
  const assets = useEditor((s) => s.doc.assets)
  const layerId = useEditor((s) => s.layerId)
  const groups = sections
    .map((section) => ({
      section,
      // The top layer comes first, as in other design tools.
      items: layers.filter((l) => l.sectionId === section.id).reverse(),
    }))
    .filter((g) => g.items.length)

  return (
    <>
      {groups.length === 0 && (
        <p className="hint">No artwork yet. Add an image or text to see it here.</p>
      )}
      {groups.map(({ section, items }) => (
        <section key={section.id} className="field">
          <h3 className="label">{section.label}</h3>
          <ul className="layer-list">
            {items.map((layer) => (
              <li key={layer.id}>
                <button
                  type="button"
                  aria-pressed={layer.id === layerId}
                  onClick={() => selectLayer(layer.id)}
                >
                  {layer.type === 'text' ? (
                    <Type size={15} aria-hidden />
                  ) : (
                    <Image size={15} aria-hidden />
                  )}
                  <span>
                    {layer.type === 'text'
                      ? layer.text.trim() || 'Empty text'
                      : assets[layer.assetId].name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <button type="button" className="secondary" onClick={reset}>
        Start over
      </button>
    </>
  )
}
