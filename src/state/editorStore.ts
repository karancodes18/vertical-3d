import { createStore } from 'zustand/vanilla'
import { readableOn } from '../domain/color'
import {
  createConfiguration,
  createDesignId,
  createId,
  type Asset,
  type Configuration,
  type Layer,
  type SectionColor,
} from '../domain/configuration'
import { activeSections, findSection, type ProductDefinition, type Vec2 } from '../domain/product'
import { layerSize } from '../rendering/paint'

export type View = '2d' | '3d'
export type Tool = 'product' | 'uploads' | 'text' | 'background' | 'layers'
export type LayerPatch = Partial<Omit<Layer, 'id' | 'type'>> & Record<string, unknown>

export interface EditorState {
  doc: Configuration
  past: Configuration[]
  future: Configuration[]
  view: View
  tool: Tool | null
  sheetId: string
  sectionId: string | null
  layerId: string | null
  /** Shows the selected section upright and zoomed in. */
  focused: boolean
}

const HISTORY_LIMIT = 100
/** Edits with the same key within this time are one undo step (typing, sliders). */
const COALESCE_MS = 800

export function createEditorStore(product: ProductDefinition, doc: Configuration) {
  const store = createStore<EditorState>(() => ({
    doc,
    past: [],
    future: [],
    view: '2d',
    tool: 'product',
    sheetId: product.sheets[0].id,
    sectionId: null,
    layerId: null,
    focused: false,
  }))
  const { getState: get, setState: set } = store
  let lastKey: string | null = null
  let lastTime = 0
  let gesture: 'none' | 'started' | 'recorded' = 'none'

  /** Applies an edit and records one undo step per gesture or coalesced series. */
  function edit(recipe: (doc: Configuration) => Configuration, key: string | null = null) {
    const { doc, past } = get()
    const next = recipe(doc)
    if (next === doc) return
    const now = Date.now()
    const coalesce =
      gesture === 'recorded' ||
      (gesture === 'none' && key !== null && key === lastKey && now - lastTime < COALESCE_MS)
    if (gesture === 'started') gesture = 'recorded'
    lastKey = key
    lastTime = now
    set({
      doc: next,
      past: coalesce ? past : [...past, doc].slice(-HISTORY_LIMIT),
      future: [],
    })
  }

  /** Selection must not point at something an undo or option change removed. */
  function repairSelection() {
    const { doc, layerId, sectionId, sheetId, focused } = get()
    const active = activeSections(product, doc.options)
    const layer = doc.layers.find((l) => l.id === layerId)
    const sectionOk = active.some((s) => s.id === sectionId)
    set({
      layerId: layer && active.some((s) => s.id === layer.sectionId) ? layerId : null,
      sectionId: sectionOk ? sectionId : null,
      focused: focused && sectionOk,
      sheetId: active.some((s) => s.sheetId === sheetId) ? sheetId : product.sheets[0].id,
    })
  }

  function step(from: 'past' | 'future') {
    const state = get()
    const target = state[from].at(-1)
    if (!target) return
    lastKey = null
    const to = from === 'past' ? 'future' : 'past'
    set({
      doc: target,
      [from]: state[from].slice(0, -1),
      [to]: [...state[to], state.doc],
    })
    repairSelection()
  }

  function targetSection() {
    const { doc, sectionId } = get()
    const active = activeSections(product, doc.options)
    return (
      active.find((s) => s.id === sectionId) ??
      active.find((s) => s.id === product.defaultSectionId) ??
      active[0]
    )
  }

  function selectLayer(id: string | null) {
    const layer = get().doc.layers.find((l) => l.id === id)
    if (!layer) return set({ layerId: null })
    const section = findSection(product, layer.sectionId)!
    set({
      layerId: layer.id,
      sectionId: section.id,
      sheetId: section.sheetId,
      tool: layer.type === 'text' ? 'text' : 'uploads',
    })
  }

  const actions = {
    undo: () => step('past'),
    redo: () => step('future'),
    beginGesture: () => void (gesture = 'started'),
    endGesture: () => void ((gesture = 'none'), (lastKey = null)),

    setView: (view: View) => set({ view }),
    setTool: (tool: Tool | null) => set({ tool }),
    setFocused: (focused: boolean) => set({ focused }),
    setSheet: (sheetId: string) =>
      set({ sheetId, sectionId: null, layerId: null, focused: false }),
    selectSection(sectionId: string | null) {
      const section = findSection(product, sectionId)
      set({
        sectionId: section?.id ?? null,
        layerId: null,
        ...(section ? { sheetId: section.sheetId } : { focused: false }),
      })
    },
    selectLayer,

    setOptions(options: Record<string, string>) {
      edit((doc) => ({ ...doc, options }))
      repairSelection()
    },
    setQuantity: (quantity: number) =>
      edit(
        (doc) => ({ ...doc, quantity: Math.min(999, Math.max(1, Math.round(quantity) || 1)) }),
        'quantity',
      ),
    setColor: (sectionIds: readonly string[], color: SectionColor) =>
      edit(
        (doc) => ({
          ...doc,
          sections: {
            ...doc.sections,
            ...Object.fromEntries(sectionIds.map((id) => [id, { color }])),
          },
        }),
        `color:${sectionIds.join()}`,
      ),

    addText() {
      const section = targetSection()
      const [x, y] = section.anchor
      const layer: Layer = {
        id: createId(),
        sectionId: section.id,
        type: 'text',
        text: 'Your text',
        x,
        y,
        rotation: 0,
        fontId: 'outfit',
        fontSize: Math.round(Math.min(section.width * 0.1, section.height * 0.6) * 10) / 10,
        color: readableOn(get().doc.sections[section.id].color.hex),
        bold: true,
        italic: false,
      }
      edit((doc) => ({ ...doc, layers: [...doc.layers, layer] }))
      selectLayer(layer.id)
    },
    addImage(asset: Asset) {
      const section = targetSection()
      const [x, y] = section.anchor
      const scale = Math.min(
        (section.width * 0.35) / asset.width,
        (section.height * 0.45) / asset.height,
      )
      const layer: Layer = {
        id: createId(),
        sectionId: section.id,
        type: 'image',
        assetId: asset.id,
        x,
        y,
        rotation: 0,
        width: asset.width * scale,
        height: asset.height * scale,
      }
      edit((doc) => ({
        ...doc,
        assets: { ...doc.assets, [asset.id]: asset },
        layers: [...doc.layers, layer],
      }))
      selectLayer(layer.id)
    },
    updateLayer(id: string, patch: LayerPatch) {
      edit(
        (doc) => ({
          ...doc,
          layers: doc.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
        }),
        `layer:${id}:${Object.keys(patch).join()}`,
      )
    },
    /** Puts a layer on another section, smaller if it would not fit there. */
    moveToSection(id: string, sectionId: string, position?: Vec2) {
      const layer = get().doc.layers.find((l) => l.id === id)
      const section = findSection(product, sectionId)
      if (!layer || !section) return
      const [x, y] = position ?? section.anchor
      const { width, height } = layerSize(layer)
      const factor = Math.min(1, (section.width * 0.9) / width, (section.height * 0.9) / height)
      actions.updateLayer(id, {
        sectionId,
        x,
        y,
        ...(layer.type === 'text'
          ? { fontSize: layer.fontSize * factor }
          : { width: width * factor, height: height * factor }),
      })
      selectLayer(id)
    },
    removeLayer(id: string) {
      edit((doc) => ({ ...doc, layers: doc.layers.filter((l) => l.id !== id) }))
      repairSelection()
    },
    duplicateLayer(id: string) {
      const source = get().doc.layers.find((l) => l.id === id)
      if (!source) return
      const copy = { ...source, id: createId(), x: source.x + 3, y: source.y + 3 }
      edit((doc) => ({ ...doc, layers: [...doc.layers, copy] }))
      selectLayer(copy.id)
    },
    /** Copies a layer to the other sections of its group, e.g. all valances. */
    repeatLayer(id: string) {
      const { doc } = get()
      const source = doc.layers.find((l) => l.id === id)
      const section = findSection(product, source?.sectionId)
      if (!source || !section) return
      const copies = activeSections(product, doc.options)
        .filter((s) => s.groupId === section.groupId && s.id !== section.id)
        .map((s) => ({
          ...source,
          id: createId(),
          sectionId: s.id,
          x: (source.x * s.width) / section.width,
          y: (source.y * s.height) / section.height,
        }))
      edit((d) => ({ ...d, layers: [...d.layers, ...copies] }))
    },
    /** Moves a layer one step among the layers of its own section. */
    moveLayer(id: string, direction: 1 | -1) {
      edit((doc) => {
        const layers = [...doc.layers]
        const from = layers.findIndex((l) => l.id === id)
        let to = from + direction
        while (layers[to] && layers[to].sectionId !== layers[from].sectionId) to += direction
        if (!layers[to]) return doc
        const [moved] = layers.splice(from, 1)
        layers.splice(to, 0, moved)
        return { ...doc, layers }
      })
    },

    reset() {
      edit(() => createConfiguration(product))
      repairSelection()
    },
    /** An ordered design must not change, so further edits get a new id. */
    startRevision() {
      set({ doc: { ...get().doc, designId: createDesignId() }, past: [], future: [] })
    },
  }

  return { ...store, actions }
}

export type EditorStore = ReturnType<typeof createEditorStore>
