import { Maximize2, Redo2, Undo2, X } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { matches } from '../domain/product'
import type { CameraView, Runtime } from '../runtime'
import { products } from '../products/registry'
import type { View } from '../state/editorStore'
import { AddToCart } from './AddToCart'
import { Ambient } from './Ambient'
import { Glass } from './glass/Glass'
import { Segmented } from './glass/Segmented'
import { PriceSummary } from './PriceSummary'
import { RuntimeContext, useActions, useActiveSections, useEditor, useRuntime } from '../runtimeContext'
import { ToolPanel, ToolRail } from './tools/Tools'
import { usePreviewInsets } from './usePreviewInsets'
import { useShortcuts } from './useShortcuts'

const Editor2D = lazy(() => import('../editor2d/Editor2D'))
const Preview3D = lazy(() => import('../preview3d/Preview3D'))

const CAMERA_VIEWS: readonly { id: CameraView; label: string }[] = [
  { id: 'orbit', label: 'Orbit' },
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
]
const VIEWS: readonly { id: View; label: string }[] = [
  { id: '2d', label: 'Design' },
  { id: '3d', label: '3D' },
]

interface Props {
  runtime: Runtime
  onSwitchProduct?: (productId: string) => void
}

export function Configurator({ runtime, onSwitchProduct }: Props) {
  return (
    <RuntimeContext value={runtime}>
      <Workspace onSwitchProduct={onSwitchProduct} />
    </RuntimeContext>
  )
}

function Workspace({ onSwitchProduct }: Pick<Props, 'onSwitchProduct'>) {
  const view = useEditor((s) => s.view)
  const tool = useEditor((s) => s.tool)
  const { setView } = useActions()
  const [cameraView, setCameraView] = useState<CameraView>('orbit')
  const insets = usePreviewInsets(view === '3d', tool !== null)
  const { product } = useRuntime()
  const lit = useEditor((s) => !!product.litWhen && matches(product.litWhen, s.doc.options))
  useShortcuts()

  return (
    <div
      className="app"
      data-view={view}
      data-panel={tool ? 'open' : 'closed'}
      data-lit={lit || undefined}
    >
      <Ambient />
      <main className="workspace">
        {view === '2d' && (
          <Suspense fallback={null}>
            <Editor2D key={`editor-${product.id}`} />
          </Suspense>
        )}
        {/* One 3D canvas for both views and all products, so the renderer never restarts.
            Everything else starts fresh with another product. */}
        <section className="preview" aria-label="3D preview" data-testid="preview-3d">
          <Suspense fallback={<p className="preview-loading">Loading 3D preview</p>}>
            <Preview3D
              view={view === '3d' ? cameraView : 'orbit'}
              compact={view === '2d'}
              insets={insets}
            />
          </Suspense>
          {view === '2d' && (
            <button type="button" className="preview-expand" onClick={() => setView('3d')}>
              <Maximize2 size={13} aria-hidden /> <span>Open 3D</span>
            </button>
          )}
        </section>
        <ToolRail />
        <ToolPanel key={`tools-${product.id}`} onSwitchProduct={onSwitchProduct} />
        {view === '3d' && (
          <Glass className="camera-views">
            <Segmented
              label="Camera"
              options={CAMERA_VIEWS}
              value={cameraView}
              onChange={setCameraView}
            />
          </Glass>
        )}
        <PriceSummary key={`price-${product.id}`} />
      </main>
      <Header key={product.id} onSwitchProduct={onSwitchProduct} />
      <Toolbar />
    </div>
  )
}

function Header({ onSwitchProduct }: Pick<Props, 'onSwitchProduct'>) {
  const { product, notifyHost } = useRuntime()
  const view = useEditor((s) => s.view)
  const { setView } = useActions()
  // One entry per family. Sizes are chosen in the product panel.
  const families = products.filter(
    (p) =>
      p === product ||
      (p.family.id !== product.family.id &&
        products.find((q) => q.family.id === p.family.id) === p),
  )

  return (
    <header className="header">
      <Glass className="header-view">
        <Segmented label="View" options={VIEWS} value={view} onChange={setView} />
      </Glass>
      <Glass className="header-title">
        {onSwitchProduct ? (
          <select
            aria-label="Product"
            value={product.id}
            onChange={(e) => onSwitchProduct(e.target.value)}
          >
            {families.map((p) => (
              <option key={p.id} value={p.id}>
                {p === product ? p.name : p.family.label}
              </option>
            ))}
          </select>
        ) : (
          <h1>{product.name}</h1>
        )}
      </Glass>
      <div className="header-actions">
        <AddToCart />
        {notifyHost && (
          <Glass className="header-close">
            <button
              type="button"
              className="icon-button"
              aria-label="Close the designer"
              onClick={() => notifyHost({ type: 'close' })}
            >
              <X size={18} aria-hidden />
            </button>
          </Glass>
        )}
      </div>
    </header>
  )
}

function Toolbar() {
  const { product } = useRuntime()
  const actions = useActions()
  const view = useEditor((s) => s.view)
  const canUndo = useEditor((s) => s.past.length > 0)
  const canRedo = useEditor((s) => s.future.length > 0)
  const sheetId = useEditor((s) => s.sheetId)
  const sectionId = useEditor((s) => s.sectionId)
  const focused = useEditor((s) => s.focused)
  const active = useActiveSections()
  const section = active.find((s) => s.id === sectionId)
  const sheets = product.sheets.filter((sheet) => active.some((s) => s.sheetId === sheet.id))

  return (
    <Glass as="footer" className="toolbar">
      <button
        type="button"
        className="icon-button"
        aria-label="Undo"
        disabled={!canUndo}
        onClick={actions.undo}
      >
        <Undo2 size={16} aria-hidden />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Redo"
        disabled={!canRedo}
        onClick={actions.redo}
      >
        <Redo2 size={16} aria-hidden />
      </button>
      {view === '3d' ? (
        <span className="toolbar-hint">Drag to rotate, scroll to zoom</span>
      ) : (
        <>
          {sheets.length > 1 && (
            <Segmented
              label="Sheet"
              options={sheets}
              value={sheetId}
              onChange={actions.setSheet}
            />
          )}
          <button
            type="button"
            className="text-button"
            disabled={!sectionId}
            title={sectionId ? undefined : 'Select a panel first'}
            onClick={() => actions.setFocused(!focused)}
          >
            {focused ? 'Show all panels' : 'Zoom to panel'}
          </button>
          {section && (
            <span className="readout">
              {section.label}
              <span className="mono">
                {Math.round(section.width * 10) / 10} × {Math.round(section.height * 10) / 10} in
              </span>
            </span>
          )}
        </>
      )}
    </Glass>
  )
}
