import type { SectionDefinition, Vec2 } from './product.ts'

const RAD = Math.PI / 180

/** Clockwise rotation in a y-down coordinate system (same convention as canvas). */
export function rotate([x, y]: Vec2, degrees: number): Vec2 {
  const c = Math.cos(degrees * RAD)
  const s = Math.sin(degrees * RAD)
  return [x * c - y * s, x * s + y * c]
}

export function sectionToSheet(section: SectionDefinition, [x, y]: Vec2): Vec2 {
  const { placement: p } = section
  const [rx, ry] = rotate([x - section.width / 2, y - section.height / 2], p.rotation)
  return [p.x + rx, p.y + ry]
}

export function sheetToSection(section: SectionDefinition, [x, y]: Vec2): Vec2 {
  const { placement: p } = section
  const [rx, ry] = rotate([x - p.x, y - p.y], -p.rotation)
  return [rx + section.width / 2, ry + section.height / 2]
}

export function containsPoint(outline: readonly Vec2[], [x, y]: Vec2): boolean {
  let inside = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i]
    const [xj, yj] = outline[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Bounding box of sections laid out on their sheet. */
export function sheetBounds(sections: readonly SectionDefinition[]): Box {
  const points = sections.flatMap((s) => s.outline.map((p) => sectionToSheet(s, p)))
  if (!points.length) return { x: 0, y: 0, width: 1, height: 1 }
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export const rectangle = (width: number, height: number): Vec2[] => [
  [0, 0],
  [width, 0],
  [width, height],
  [0, height],
]
