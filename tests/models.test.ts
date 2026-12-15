import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { describe, expect, it } from 'vitest'
import { canopyTents } from '../src/products/canopyTent/definition'

/** 2D and 3D agree only if every section mesh exists and its UVs span the section. */
describe('tent models', () => {
  it.each(canopyTents.map((t) => [t.id, t] as const))('%s matches its definition', async (id, tent) => {
    await MeshoptDecoder.ready
    const io = new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
    const file = id.replace('canopy-', '')
    const document = await io.read(`src/products/canopyTent/models/${file}.glb`)
    const nodes = document.getRoot().listNodes()

    for (const section of tent.sections.filter((s) => !s.surface)) {
      const node = nodes.find((n) => n.getName() === section.id)
      const primitive = node?.getMesh()?.listPrimitives()[0]
      expect(primitive, section.id).toBeDefined()
      const uv = primitive!.getAttribute('TEXCOORD_0')!
      const position = primitive!.getAttribute('POSITION')!
      let [minU, minV, maxU, maxV] = [1, 1, 0, 0]
      let top = { v: 1, y: 0 }
      let bottom = { v: 0, y: 0 }
      const matrix = node!.getWorldMatrix()
      for (let i = 0; i < uv.getCount(); i++) {
        const [u, v] = uv.getElement(i, [0, 0])
        const [x, py, z] = position.getElement(i, [0, 0, 0])
        const y = matrix[1] * x + matrix[5] * py + matrix[9] * z + matrix[13]
        minU = Math.min(minU, u)
        maxU = Math.max(maxU, u)
        minV = Math.min(minV, v)
        maxV = Math.max(maxV, v)
        if (v <= top.v) top = { v, y }
        if (v >= bottom.v) bottom = { v, y }
      }
      for (const [actual, expected] of [
        [minU, 0],
        [minV, 0],
        [maxU, 1],
        [maxV, 1],
      ])
        expect(actual, section.id).toBeCloseTo(expected, 1)
      // Artwork must not be upside down.
      expect(top.y, section.id).toBeGreaterThan(bottom.y)
    }
  })
})

describe('clearances', () => {
  it.each(canopyTents.map((t) => [t.id, t] as const))('%s has no intersecting parts', async (id, tent) => {
    await MeshoptDecoder.ready
    const io = new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
    const file = id.replace('canopy-', '')
    const document = await io.read(`src/products/canopyTent/models/${file}.glb`)
    const points = (name: string) => {
      const node = document.getRoot().listNodes().find((n) => n.getName() === name)!
      const m = node.getWorldMatrix()
      return node.getMesh()!.listPrimitives().flatMap((primitive) => {
        const position = primitive.getAttribute('POSITION')!
        return Array.from({ length: position.getCount() }, (_, i) => {
          const [x, y, z] = position.getElement(i, [0, 0, 0])
          return [
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14],
          ]
        })
      })
    }
    const radius = ([x, , z]: number[]) => Math.max(Math.abs(x), Math.abs(z))
    const max = (values: number[]) => values.reduce((a, b) => Math.max(a, b), -Infinity)
    const min = (values: number[]) => values.reduce((a, b) => Math.min(a, b), Infinity)

    const wall = tent.sections.find((s) => s.id === 'wall-back-outside')!
    const [wx, wallTop, wz] = wall.surface!(0, 0)
    const wallPlane = Math.max(Math.abs(wx), Math.abs(wz))
    // Walls end exactly at the planes of their neighbours.
    expect(Math.abs(wx)).toBeCloseTo(Math.abs(wz))

    const frame = [...points('legs'), ...points('mechanism')]
    const lining = points('lining')
    // From the inside out: frame, wall, valance.
    expect(max(frame.map(radius))).toBeLessThan(wallPlane - 0.2)
    const besideWall = lining.filter((p) => p[1] < wallTop)
    expect(min(besideWall.map(radius))).toBeGreaterThan(wallPlane + 0.2)
    // The centre pole ends below the fabric that is directly above it.
    const top = max(frame.map((p) => p[1]))
    const poleRadius = max(frame.filter((p) => p[1] > top - 1).map(radius))
    const above = lining.filter((p) => radius(p) <= poleRadius)
    expect(above.length).toBeGreaterThan(0)
    expect(top).toBeLessThan(min(above.map((p) => p[1])))
  })
})
