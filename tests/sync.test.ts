import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createConfiguration, type Configuration } from '../src/domain/configuration'
import { findProduct } from '../src/products/registry'
import type { AssetStore } from '../src/rendering/assets'
import { SurfaceStore } from '../src/rendering/surfaces'
import { createEditorStore } from '../src/state/editorStore'

vi.mock('../src/rendering/fonts', () => ({ cssFont: () => '', loadFont: () => null }))

const tent = findProduct('canopy-tent-10x10')!

/** A canvas that records the background colors painted on it. */
function fakeCanvas() {
  const painted: string[] = []
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) =>
      key in target ? target[key] : key === 'measureText' ? () => ({ width: 50 }) : () => {},
    set: (target, key: string, value) => {
      target[key] = value
      return true
    },
  })
  ctx.fillRect = () => painted.push(ctx.fillStyle as string)
  return { width: 0, height: 0, painted, getContext: () => ctx }
}

/** The 2D editor and the 3D preview both show the canvases of this store. */
describe('2D and 3D synchronization', () => {
  let nextFrame: (() => void) | null
  let assetListeners: Set<(id: string) => void>
  let editor: ReturnType<typeof createEditorStore>
  let surfaces: SurfaceStore
  const painted = (id: string) => (surfaces.canvas(id) as unknown as { painted: string[] }).painted
  const runFrame = () => {
    const frame = nextFrame
    nextFrame = null
    frame?.()
  }
  const color = (hex: string) => ({ hex, name: hex, source: 'custom' as const })

  beforeEach(() => {
    nextFrame = null
    vi.stubGlobal('document', { createElement: fakeCanvas })
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => ((nextFrame = run), 1))
    vi.stubGlobal('cancelAnimationFrame', () => (nextFrame = null))
    assetListeners = new Set()
    const assets = {
      image: () => undefined,
      subscribe: (listener: (id: string) => void) => {
        assetListeners.add(listener)
        return () => assetListeners.delete(listener)
      },
    } as unknown as AssetStore
    const doc: Configuration = createConfiguration(tent)
    editor = createEditorStore(tent, doc)
    surfaces = new SurfaceStore(tent, assets, doc)
    editor.subscribe((state, before) => {
      if (state.doc !== before.doc) surfaces.update(state.doc)
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('gives every view the same canvas', () => {
    expect(surfaces.canvas('roof-front')).toBe(surfaces.canvas('roof-front'))
    expect(surfaces.canvas('roof-front')).not.toBe(surfaces.canvas('roof-back'))
  })

  it('tells all views of a section about an edit, and no others', () => {
    const [editor2d, preview3d, otherSection] = [vi.fn(), vi.fn(), vi.fn()]
    surfaces.subscribe('roof-front', editor2d)
    surfaces.subscribe('roof-front', preview3d)
    surfaces.subscribe('roof-back', otherSection)
    editor.actions.setColor(['roof-front'], color('#ff0000'))
    runFrame()
    expect(editor2d).toHaveBeenCalledOnce()
    expect(preview3d).toHaveBeenCalledOnce()
    expect(otherSection).not.toHaveBeenCalled()
    expect(painted('roof-front').at(-1)).toBe('#ff0000')
    expect(painted('roof-back')).toHaveLength(1)
  })

  it('paints once per frame, however many edits there were', () => {
    editor.actions.selectSection('roof-front')
    editor.actions.addText()
    surfaces.canvas('roof-front')
    runFrame()
    const before = painted('roof-front').length
    const { id } = editor.getState().doc.layers[0]
    for (let x = 0; x < 20; x++) editor.actions.updateLayer(id, { x })
    runFrame()
    expect(painted('roof-front')).toHaveLength(before + 1)
  })

  it('shows the old design again after undo', () => {
    surfaces.canvas('roof-front')
    const original = editor.getState().doc.sections['roof-front'].color.hex
    editor.actions.setColor(['roof-front'], color('#00ff00'))
    runFrame()
    editor.actions.undo()
    runFrame()
    expect(painted('roof-front').at(-1)).toBe(original)
  })

  it('lets go of the asset store when the product is switched', () => {
    expect(assetListeners.size).toBe(1)
    surfaces.dispose()
    expect(assetListeners.size).toBe(0)
  })
})
