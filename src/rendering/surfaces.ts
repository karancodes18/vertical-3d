import type { Configuration, Layer } from '../domain/configuration'
import type { ProductDefinition, SectionDefinition } from '../domain/product'
import type { AssetStore } from './assets'
import { loadFont } from './fonts'
import { paintSection, tracePath } from './paint'

const MAX_TEXTURE_SIZE = 1536

interface Surface {
  section: SectionDefinition
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  scale: number
  color: string
  layers: Layer[]
  listeners: Set<() => void>
  colorListeners: Set<() => void>
}

const sameItems = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((item, i) => item === b[i])

/**
 * One canvas per section, shared by the 2D editor and the 3D textures.
 *
 * On every document change only the sections whose input changed are repainted,
 * at most once per frame. This is what keeps dragging smooth on both views.
 */
export class SurfaceStore {
  private surfaces = new Map<string, Surface>()
  private dirty = new Set<Surface>()
  private frame = 0
  private product: ProductDefinition
  private assets: AssetStore
  private doc: Configuration
  private unsubscribe: () => void

  constructor(product: ProductDefinition, assets: AssetStore, doc: Configuration) {
    this.product = product
    this.assets = assets
    this.doc = doc
    this.unsubscribe = assets.subscribe((id) => {
      for (const surface of this.surfaces.values()) {
        if (surface.layers.some((l) => l.type === 'image' && l.assetId === id)) {
          this.invalidate(surface)
        }
      }
    })
  }

  canvas(sectionId: string): HTMLCanvasElement {
    return this.surface(sectionId).canvas
  }

  subscribe(sectionId: string, listener: () => void): () => void {
    const { listeners } = this.surface(sectionId)
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  /** Called when the base color changes, while the canvas still shows the old one. */
  subscribeColor(sectionId: string, listener: () => void): () => void {
    const { colorListeners } = this.surface(sectionId)
    colorListeners.add(listener)
    return () => colorListeners.delete(listener)
  }

  update(doc: Configuration) {
    this.doc = doc
    for (const surface of this.surfaces.values()) {
      const { color, layers } = this.input(surface.section.id)
      // Layers are immutable, so comparing references is enough.
      if (color === surface.color && sameItems(layers, surface.layers)) continue
      if (color !== surface.color) surface.colorListeners.forEach((notify) => notify())
      surface.color = color
      surface.layers = layers
      this.invalidate(surface)
    }
  }

  /** Repaints pending sections immediately. */
  flush = () => {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    for (const surface of this.dirty) {
      this.paint(surface)
      surface.listeners.forEach((notify) => notify())
    }
    this.dirty.clear()
  }

  /** Renders a section at any resolution, clipped to its cut line. */
  export(sectionId: string, maxSize: number): HTMLCanvasElement {
    const section = this.product.sections.find((s) => s.id === sectionId)!
    const scale = maxSize / Math.max(section.width, section.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(section.width * scale)
    canvas.height = Math.round(section.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.scale(scale, scale)
    tracePath(ctx, section)
    ctx.clip()
    paintSection(ctx, { section, ...this.input(sectionId), image: this.assets.image })
    return canvas
  }

  /** The asset store outlives a product, so it must not keep these canvases alive. */
  dispose() {
    this.unsubscribe()
    cancelAnimationFrame(this.frame)
    this.dirty.clear()
    this.surfaces.clear()
  }

  private input(sectionId: string) {
    return {
      color: this.doc.sections[sectionId].color.hex,
      layers: this.doc.layers.filter((l) => l.sectionId === sectionId),
    }
  }

  private surface(sectionId: string): Surface {
    const existing = this.surfaces.get(sectionId)
    if (existing) return existing
    const section = this.product.sections.find((s) => s.id === sectionId)
    if (!section) throw new Error(`Unknown section "${sectionId}"`)
    const scale = MAX_TEXTURE_SIZE / Math.max(section.width, section.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(section.width * scale)
    canvas.height = Math.round(section.height * scale)
    const surface: Surface = {
      section,
      canvas,
      ctx: canvas.getContext('2d')!,
      scale,
      ...this.input(sectionId),
      listeners: new Set(),
      colorListeners: new Set(),
    }
    this.surfaces.set(sectionId, surface)
    this.paint(surface)
    return surface
  }

  private invalidate(surface: Surface) {
    this.dirty.add(surface)
    this.frame ||= requestAnimationFrame(this.flush)
  }

  private paint(surface: Surface) {
    const { ctx, section, scale, color, layers } = surface
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    paintSection(ctx, { section, color, layers, image: this.assets.image })
    for (const layer of layers) {
      if (layer.type === 'text') loadFont(layer)?.then(() => this.invalidate(surface))
    }
  }
}
