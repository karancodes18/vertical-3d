/** Width of the curved edge of the glass, in pixels. */
const BEZEL = 18

/**
 * Displacement map of a rounded glass slab for feDisplacementMap: red moves the
 * background horizontally, green vertically, and 128 means no movement. The flat
 * middle does not refract. Towards the edge the surface curves more and more.
 */
export function createDisplacementMap(width: number, height: number, radius: number): string {
  // Half the resolution is enough for a smooth gradient.
  const w = Math.max(1, Math.round(width / 2))
  const h = Math.max(1, Math.round(height / 2))
  const r = Math.min(radius, width / 2, height / 2)
  const bezel = Math.min(BEZEL, width / 2, height / 2)
  const image = new ImageData(w, h)

  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * 2 - width / 2
      const y = (j + 0.5) * 2 - height / 2
      // Signed distance to a rounded rectangle, and its direction.
      const qx = Math.abs(x) - width / 2 + r
      const qy = Math.abs(y) - height / 2 + r
      const isCorner = qx > 0 && qy > 0
      const corner = Math.hypot(qx, qy) || 1
      const depth = r - (isCorner ? corner : Math.max(qx, qy))
      const nx = (isCorner ? qx / corner : qx > qy ? 1 : 0) * Math.sign(x)
      const ny = (isCorner ? qy / corner : qx > qy ? 0 : 1) * Math.sign(y)
      const bend = Math.max(0, 1 - Math.max(0, depth) / bezel) ** 2
      const k = (j * w + i) * 4
      image.data[k] = 128 - nx * bend * 127
      image.data[k + 1] = 128 - ny * bend * 127
      image.data[k + 2] = 128
      image.data[k + 3] = 255
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return canvas.toDataURL()
}
