import {
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three'
import { once } from './once'

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * A photo studio as a high dynamic range panorama: soft daylight from above, two
 * large softboxes and a bright floor. It provides reflections for the metal frame
 * and soft light that wraps around the fabric.
 */
export const studioEnvironment = once(() => {
  const width = 256
  const height = 128
  const data = new Uint16Array(width * height * 4)
  // Azimuth and elevation of the centre, half extents (degrees), intensity.
  const boxes = [
    { azimuth: 50, elevation: 42, w: 34, h: 24, power: 7 },
    { azimuth: 215, elevation: 35, w: 40, h: 16, power: 4 },
    { azimuth: 130, elevation: 12, w: 9, h: 40, power: 3 },
  ]
  for (let y = 0; y < height; y++) {
    const elevation = -90 + ((y + 0.5) / height) * 180
    const sky = 0.62 + 0.5 * smooth(0, 80, elevation)
    const base = elevation > 0 ? sky : 0.62 - 0.14 * smooth(0, -70, elevation)
    for (let x = 0; x < width; x++) {
      const azimuth = ((x + 0.5) / width) * 360
      let light = base
      for (const box of boxes) {
        const distance = Math.abs(((azimuth - box.azimuth + 540) % 360) - 180)
        const inside =
          smooth(box.w, box.w * 0.8, distance) *
          smooth(box.h, box.h * 0.8, Math.abs(elevation - box.elevation))
        light += box.power * inside
      }
      const warmth = elevation > 0 ? 0 : 0.03
      const i = (y * width + x) * 4
      data[i] = DataUtils.toHalfFloat(light * (1 + warmth))
      data[i + 1] = DataUtils.toHalfFloat(light)
      data[i + 2] = DataUtils.toHalfFloat(light * (1.03 - warmth * 2))
      data[i + 3] = DataUtils.toHalfFloat(1)
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType)
  texture.mapping = EquirectangularReflectionMapping
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
})

function tile(size: number, pixel: (x: number, y: number) => readonly [number, number, number]) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size)
      data.set([r * 255, g * 255, b * 255, 255], (y * size + x) * 4)
    }
  const texture = new DataTexture(data, size, size, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

/** Normal map of soft vertical folds, as in a hanging fabric wall. */
export const foldsTexture = once(() => {
  const waves = [
    { kx: 3, ky: 0, phase: 0.4, height: 1 },
    { kx: 8, ky: 0, phase: 2.1, height: 0.35 },
    { kx: 13, ky: 1, phase: 4.4, height: 0.12 },
    { kx: 2, ky: 1, phase: 1.3, height: 0.35 },
  ]
  return tile(256, (u, v) => {
    let dx = 0
    let dy = 0
    for (const { kx, ky, phase, height } of waves) {
      const slope = Math.cos(2 * Math.PI * (kx * u + ky * v) + phase) * height * 0.05
      dx += slope * kx
      dy += slope * ky
    }
    const length = Math.hypot(dx, dy, 1)
    return [0.5 - dx / length / 2, 0.5 - dy / length / 2, 0.5 + 1 / length / 2]
  })
})

/**
 * Normal map of what stays in fabric that was folded and packed: soft waves and
 * short straight creases. Everything wraps around, so the texture has no seams.
 */
export const creasesTexture = once(() => {
  const size = 512
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const waves = Array.from({ length: 9 }, () => {
    const [kx, ky] = [Math.round(random() * 6 - 3), Math.round(random() * 6 - 3)]
    return { kx, ky, phase: random() * 7, height: 0.006 / (1 + Math.hypot(kx, ky)) }
  })
  const creases = Array.from({ length: 22 }, () => {
    // Fabric is folded along its sides, so most creases are nearly level or upright.
    const angle = (random() < 0.5 ? 0 : Math.PI / 2) + (random() - 0.5) * 0.7
    return {
      x: random(),
      y: random(),
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      reach: 0.08 + random() * 0.16,
      width: 0.006 + random() * 0.008,
      height: (random() < 0.5 ? -1 : 1) * (0.0006 + random() * 0.0009),
    }
  })
  const wrap = (d: number) => d - Math.round(d)
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size]
      let h = 0
      for (const w of waves) h += Math.sin(2 * Math.PI * (w.kx * u + w.ky * v) + w.phase) * w.height
      for (const c of creases) {
        const [dx, dy] = [wrap(u - c.x), wrap(v - c.y)]
        const along = (dx * c.cos + dy * c.sin) / c.reach
        if (Math.abs(along) >= 1) continue
        const across = (dy * c.cos - dx * c.sin) / c.width
        h += c.height * (1 - along * along) ** 2 * Math.exp(-across * across)
      }
      height[y * size + x] = h
    }
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]
  return tile(size, (u, v) => {
    const [x, y] = [Math.round(u * size), Math.round(v * size)]
    const dx = ((at(x + 1, y) - at(x - 1, y)) * size) / 2
    const dy = ((at(x, y + 1) - at(x, y - 1)) * size) / 2
    const length = Math.hypot(dx, dy, 1)
    return [0.5 - dx / length / 2, 0.5 - dy / length / 2, 0.5 + 1 / length / 2]
  })
})

/** Cloudy noise around 0.5 that repeats without seams. Much cheaper than computing it per pixel. */
export const noiseTexture = once(() => {
  const size = 256
  let seed = 11
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const octaves = [6, 12, 24, 48].map((cells, i) => ({
    cells,
    strength: 0.5 ** i,
    values: Float32Array.from({ length: cells * cells }, () => random() - 0.5),
  }))
  return tile(size, (u, v) => {
    let sum = 0
    for (const { cells, strength, values } of octaves) {
      const [x, y] = [u * cells, v * cells]
      const [i, j] = [Math.floor(x), Math.floor(y)]
      const [a, b] = [smooth(0, 1, x - i), smooth(0, 1, y - j)]
      const at = (p: number, q: number) => values[((j + q) % cells) * cells + ((i + p) % cells)]
      const top = at(0, 0) * (1 - a) + at(1, 0) * a
      const bottom = at(0, 1) * (1 - a) + at(1, 1) * a
      sum += (top * (1 - b) + bottom * b) * strength
    }
    const value = Math.min(1, Math.max(0, 0.5 + sum))
    return [value, value, value]
  })
})
