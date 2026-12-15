import { createStore } from 'zustand/vanilla'
import type { Catalog } from './domain/api'
import { createConfiguration, type Configuration } from './domain/configuration'
import type { ProductDefinition } from './domain/product'
import { demoCart, type CartGateway } from './embed/host'
import type { FrameMessage } from './embed/protocol'
import { AssetStore } from './rendering/assets'
import { SurfaceStore } from './rendering/surfaces'
import type { ConfiguratorApi } from './services/api'
import { loadDraft, saveDraft } from './state/drafts'
import { createEditorStore } from './state/editorStore'
import { createQuoteStore } from './state/quoteStore'

export type CameraView = 'orbit' | 'front' | 'back' | 'left' | 'right' | 'top'

/** Renders the 3D scene from a fixed angle. Provided by the 3D view once loaded. */
export type CaptureView = (view: CameraView, width: number, height: number) => HTMLCanvasElement

/** The 3D view comes and goes, so the export asks for the current renderer. */
function createCaptureSlot() {
  let current: CaptureView | null = null
  return {
    register: (capture: CaptureView | null) => void (current = capture),
    get: () => current,
  }
}

export interface Services {
  api: ConfiguratorApi
  assets: AssetStore
  cart?: CartGateway
  notifyHost?: (message: FrameMessage) => void
}

export interface RuntimeOptions {
  /** Starts from this design instead of the saved draft. */
  initial?: Configuration
  /** Preselects the options of a Shopify variant. */
  variantId?: string | null
}

/** Wires up one configurator instance. Contains no React, so it is easy to host or test. */
export function createRuntime(
  product: ProductDefinition,
  { api, assets, cart = demoCart, notifyHost }: Services,
  { initial, variantId }: RuntimeOptions = {},
) {
  const doc = initial ?? loadDraft(product) ?? createConfiguration(product)
  const editor = createEditorStore(product, doc)
  const quotes = createQuoteStore(product, api)
  const surfaces = new SurfaceStore(product, assets, doc)
  const catalog = createStore<{ data: Catalog | null }>(() => ({ data: null }))

  void assets.restore(Object.keys(doc.assets))
  quotes.update(doc)

  let saveTimer: ReturnType<typeof setTimeout> | undefined
  function saveNow() {
    clearTimeout(saveTimer)
    saveTimer = undefined
    saveDraft(editor.getState().doc)
  }
  editor.subscribe((state, previous) => {
    if (state.doc === previous.doc) return
    surfaces.update(state.doc)
    quotes.update(state.doc)
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveNow, 300)
  })
  quotes.subscribe(({ quote }, previous) => {
    if (quote && quote !== previous.quote) notifyHost?.({ type: 'price', quote })
  })

  async function loadCatalog() {
    try {
      const data = await api.catalog(product.id)
      catalog.setState({ data })
      const variant = data.variants.find((v) => v.id === variantId)
      if (variant) editor.actions.setOptions({ ...editor.getState().doc.options, ...variant.options })
    } catch {
      // Option prices are a nicety. The quote reports an unreachable store.
    }
  }
  void loadCatalog()

  return {
    product,
    assets,
    api,
    cart,
    notifyHost,
    editor,
    quotes,
    surfaces,
    catalog,
    capture: createCaptureSlot(),
    /** Call when another product replaces this one. */
    dispose() {
      if (saveTimer) saveNow()
      quotes.dispose()
      surfaces.dispose()
    },
  }
}

export type Runtime = ReturnType<typeof createRuntime>
