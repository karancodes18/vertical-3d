import { describe, expect, it } from 'vitest'
import { parseColor, tint } from '../src/domain/color'
import {
  createConfiguration,
  finalizeConfiguration,
  parseConfiguration,
  resizeConfiguration,
  type Layer,
} from '../src/domain/configuration'
import { containsPoint, sectionToSheet, sheetToSection } from '../src/domain/geometry'
import { activeSections, type Vec3 } from '../src/domain/product'
import { findProduct, products } from '../src/products/registry'

const tent = findProduct('canopy-tent-10x10')!
const layer = (sectionId: string): Layer => ({
  id: `on-${sectionId}`,
  sectionId,
  type: 'image',
  assetId: sectionId,
  x: 60,
  y: 37.25,
  rotation: 0,
  width: 20,
  height: 10,
})
const asset = (id: string) => ({
  id,
  name: 'logo.png',
  mimeType: 'image/png',
  bytes: 1,
  width: 200,
  height: 100,
})

describe('product definitions', () => {
  it.each(products.map((p) => [p.id, p] as const))('%s is consistent', (_, product) => {
    const ids = product.sections.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain(product.defaultSectionId)
    for (const section of product.sections) {
      expect(product.groups.some((g) => g.id === section.groupId)).toBe(true)
      expect(product.sheets.some((s) => s.id === section.sheetId)).toBe(true)
      expect(containsPoint(section.outline, section.anchor)).toBe(true)
      if (section.reverseId) expect(ids).toContain(section.reverseId)
    }
  })

  it('never overlaps the sections that are visible together', () => {
    for (const product of products)
      for (const walls of ['none', 'one-double', 'three-double'])
        for (const half of walls === 'three-double' ? ['none'] : ['none', 'double']) {
          const active = activeSections(product, {
            sideWalls: walls,
            halfWalls: half,
            coverage: 'four-sided',
          })
          for (const a of active)
            for (const b of active) {
              if (a === b || a.sheetId !== b.sheetId) continue
              const centre = sectionToSheet(a, a.anchor)
              expect(containsPoint(b.outline, sheetToSection(b, centre))).toBe(false)
            }
        }
  })

  it('faces every generated surface outwards, with artwork the right way round', () => {
    for (const product of products)
      for (const section of product.sections) {
        if (!section.surface) continue
        const at = section.surface
        const [w, h] = [section.width, section.height]
        const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
        const right = sub(at(w, h / 2), at(0, h / 2))
        const up = sub(at(w / 2, 0), at(w / 2, h))
        const normal = [
          right[1] * up[2] - right[2] * up[1],
          right[2] * up[0] - right[0] * up[2],
          right[0] * up[1] - right[1] * up[0],
        ]
        const centre = at(w / 2, h / 2)
        const outward =
          normal[0] * centre[0] + normal[2] * centre[2] || normal[1] * centre[1]
        expect(Math.sign(outward), section.id).toBe(section.id.endsWith('-inside') ? -1 : 1)
      }
  })
})

describe('configuration', () => {
  it('survives a JSON round trip and rejects damaged documents', () => {
    const doc = createConfiguration(tent)
    expect(parseConfiguration(tent, JSON.parse(JSON.stringify(doc)))).toEqual(doc)
    expect(parseConfiguration(tent, { ...doc, schemaVersion: 99 })).toBeNull()
    expect(parseConfiguration(tent, { ...doc, layers: [layer('nowhere')] })).toBeNull()
    expect(parseConfiguration(findProduct('table-cover-6ft')!, doc)).toBeNull()
  })

  it('drops artwork and files of sections that are not ordered', () => {
    const doc = createConfiguration(tent)
    doc.layers = [layer('roof-front'), layer('wall-back-outside')]
    doc.assets = {
      'roof-front': asset('roof-front'),
      'wall-back-outside': asset('wall-back-outside'),
    }
    const final = finalizeConfiguration(tent, doc)
    expect(final.layers.map((l) => l.sectionId)).toEqual(['roof-front'])
    expect(Object.keys(final.assets)).toEqual(['roof-front'])
    expect(Object.keys(final.sections)).toHaveLength(8)
  })

  it('keeps relative positions when changing size', () => {
    const small = findProduct('canopy-tent-5x5')!
    const doc = createConfiguration(tent)
    doc.options.setup = 'light-frame'
    doc.assets = { 'roof-front': asset('roof-front') }
    doc.layers = [layer('roof-front')]
    const resized = resizeConfiguration(tent, small, doc)
    expect(resized.layers[0]).toMatchObject({ x: 30, y: 20.75, width: 10, height: 5 })
    expect(resized.options.setup).toBe('frame')
    expect(parseConfiguration(small, resized)).not.toBeNull()
  })
})

describe('geometry and colour', () => {
  it('converts between sheet and section space', () => {
    for (const section of tent.sections) {
      const [x, y] = sheetToSection(section, sectionToSheet(section, [12, 7]))
      expect(x).toBeCloseTo(12)
      expect(y).toBeCloseTo(7)
    }
  })

  it('parses colours', () => {
    expect(parseColor('pantone 185 c')).toMatchObject({ source: 'pantone', hex: '#e4002b' })
    expect(parseColor('#FFF')).toMatchObject({ source: 'custom', hex: '#ffffff' })
    expect(parseColor('banana')).toBeNull()
    expect(tint('#000000', 1)).toBe('#ffffff')
  })
})
