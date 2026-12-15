import { Layers, Package, Palette, Type, Upload, X, type LucideIcon } from 'lucide-react'
import type { Tool } from '../../state/editorStore'
import { Glass } from '../glass/Glass'
import { useActions, useEditor } from '../../runtimeContext'
import { BackgroundPanel } from './BackgroundPanel'
import { LayersPanel } from './LayersPanel'
import { ProductPanel } from './ProductPanel'
import { TextPanel } from './TextPanel'
import { UploadsPanel } from './UploadsPanel'

const TOOLS: { id: Tool; label: string; icon: LucideIcon }[] = [
  { id: 'product', label: 'Product', icon: Package },
  { id: 'uploads', label: 'Uploads', icon: Upload },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'background', label: 'Colors', icon: Palette },
  { id: 'layers', label: 'Layers', icon: Layers },
]

export function ToolRail() {
  const tool = useEditor((s) => s.tool)
  const { setTool } = useActions()
  return (
    <Glass as="nav" className="rail" aria-label="Tools">
      {TOOLS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === tool}
          onClick={() => setTool(id === tool ? null : id)}
        >
          <Icon size={18} aria-hidden />
          {label}
        </button>
      ))}
    </Glass>
  )
}

export function ToolPanel({
  onSwitchProduct,
}: {
  onSwitchProduct?: (productId: string) => void
}) {
  const tool = useEditor((s) => s.tool)
  const { setTool } = useActions()
  if (!tool) return null
  return (
    <Glass as="aside" className="panel" aria-label={TOOLS.find((t) => t.id === tool)!.label}>
      <div className="panel-header">
        <h2>{TOOLS.find((t) => t.id === tool)!.label}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close panel"
          onClick={() => setTool(null)}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      <div className="panel-body" key={tool}>
        {tool === 'product' && <ProductPanel onSwitchProduct={onSwitchProduct} />}
        {tool === 'uploads' && <UploadsPanel />}
        {tool === 'text' && <TextPanel />}
        {tool === 'background' && <BackgroundPanel />}
        {tool === 'layers' && <LayersPanel />}
      </div>
    </Glass>
  )
}
