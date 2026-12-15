import type { Layer, TextLayer } from '../domain/configuration'
import type { SectionDefinition } from '../domain/product'
import { cssFont } from './fonts'

const LINE_HEIGHT = 1.15
/** Text is measured at a fixed size, so its box scales exactly with the font size. */
const MEASURE_SIZE = 100

let measureContext: CanvasRenderingContext2D | null = null

export function measureText(layer: TextLayer): { width: number; height: number } {
  measureContext ??= document.createElement('canvas').getContext('2d')!
  measureContext.font = cssFont(layer, MEASURE_SIZE)
  const lines = layer.text.split('\n')
  const widest = Math.max(...lines.map((line) => measureContext!.measureText(line).width))
  return {
    width: Math.max((widest * layer.fontSize) / MEASURE_SIZE, layer.fontSize * 0.5),
    height: lines.length * layer.fontSize * LINE_HEIGHT,
  }
}

export function layerSize(layer: Layer): { width: number; height: number } {
  return layer.type === 'text' ? measureText(layer) : { width: layer.width, height: layer.height }
}

export function tracePath(
  ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath'>,
  section: SectionDefinition,
) {
  ctx.beginPath()
  section.outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

export interface SectionArt {
  section: SectionDefinition
  color: string
  layers: readonly Layer[]
  image: (assetId: string) => CanvasImageSource | undefined
}

/**
 * The only place where a design becomes pixels. The 2D editor, the 3D textures
 * and the PDF all call it, so they cannot disagree. Units are inches: the caller
 * sets the resolution through the context's transform.
 *
 * The result is not clipped to the cut line. The extra ink is the print bleed,
 * and it prevents light seams between neighbouring panels in 3D.
 */
export function paintSection(ctx: CanvasRenderingContext2D, art: SectionArt) {
  const { section, color, layers, image } = art
  ctx.fillStyle = color
  ctx.fillRect(0, 0, section.width, section.height)
  ctx.imageSmoothingQuality = 'high'
  for (const layer of layers) {
    ctx.save()
    ctx.translate(layer.x, layer.y)
    ctx.rotate((layer.rotation * Math.PI) / 180)
    if (layer.type === 'image') {
      const source = image(layer.assetId)
      if (source) {
        ctx.drawImage(source, -layer.width / 2, -layer.height / 2, layer.width, layer.height)
      }
    } else {
      const scale = layer.fontSize / MEASURE_SIZE
      const lines = layer.text.split('\n')
      ctx.scale(scale, scale)
      ctx.font = cssFont(layer, MEASURE_SIZE)
      ctx.fillStyle = layer.color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      lines.forEach((line, i) => {
        ctx.fillText(line, 0, (i - (lines.length - 1) / 2) * MEASURE_SIZE * LINE_HEIGHT)
      })
    }
    ctx.restore()
  }
}
