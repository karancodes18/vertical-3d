/**
 * Turns the supplied tent GLBs (public/glb) into web-ready models:
 *
 *   node scripts/prepare-tent-models.mjs
 *
 * Contract with the app: a model is in inches, and every printable section is a
 * mesh whose name is the section id and whose first UV set spans 0..1 over the
 * section. The original UVs are kept as the second set for the normal map.
 */
import { mkdir } from 'node:fs/promises'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import {
  dedup,
  meshopt,
  prune,
  simplifyPrimitive,
  textureCompress,
  weld,
} from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const MODELS = [
  { source: 'Tent_5_5.glb', output: 'tent-5x5.glb', width: 60 },
  { source: 'Tent 6.5_6.5.glb', output: 'tent-6x6.glb', width: 78, smooth: 4 },
  { source: 'Tent_8_8.glb', output: 'tent-8x8.glb', width: 96, smooth: 4 },
  // No 10x10 was supplied: scale the 8x8 and pull its telescopic legs out.
  { source: 'Tent_8_8.glb', output: 'tent-10x10.glb', width: 120, raise: 19, smooth: 4 },
]
const SOURCE_DIR = 'public/glb'
const OUTPUT_DIR = 'src/products/canopyTent/models'

/** Section-space UV from the normalised position inside the UV island. */
const UPRIGHT = {
  front: (u, v) => [u, v],
  back: (u, v) => [1 - u, 1 - v],
  left: (u, v) => [v, 1 - u],
  right: (u, v) => [1 - v, u],
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

/** Groups triangles that are connected in UV space. */
function uvIslands(primitive) {
  const uv = primitive.getAttribute('TEXCOORD_0')
  const index = primitive.getIndices().getArray()
  const parent = Array.from({ length: uv.getCount() }, (_, i) => i)
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const seen = new Map()
  for (let i = 0; i < uv.getCount(); i++) {
    const key = uv.getElement(i, []).map((n) => n.toFixed(5)).join()
    if (seen.has(key)) parent[find(i)] = find(seen.get(key))
    else seen.set(key, i)
  }
  for (let t = 0; t < index.length; t += 3) {
    parent[find(index[t])] = find(index[t + 1])
    parent[find(index[t + 2])] = find(index[t + 1])
  }
  const islands = new Map()
  for (let t = 0; t < index.length; t += 3) {
    const root = find(index[t])
    if (!islands.has(root)) islands.set(root, [])
    islands.get(root).push(index[t], index[t + 1], index[t + 2])
  }
  return [...islands.values()]
}

function bounds(points) {
  const min = points[0].slice()
  const max = points[0].slice()
  for (const p of points)
    p.forEach((n, i) => {
      min[i] = Math.min(min[i], n)
      max[i] = Math.max(max[i], n)
    })
  return { min, max, centre: min.map((n, i) => (n + max[i]) / 2) }
}

const FABRIC_GAP = 0.35
const radius = ([x, , z]) => Math.max(Math.abs(x), Math.abs(z))

function* vertices(primitive) {
  const position = primitive.getAttribute('POSITION')
  for (let i = 0; i < position.getCount(); i++) yield [position.getElement(i, []), i, position]
}

const fabricEdge = (printed) => [...vertices(printed)].reduce((e, [p]) => Math.max(e, radius(p)), 0)

/** Height at which roof and valance meet. */
function eaveHeight(printed) {
  const edge = fabricEdge(printed)
  return [...vertices(printed)].reduce(
    (y, [p]) => (radius(p) > edge * 0.97 ? Math.max(y, p[1]) : y),
    -Infinity,
  )
}

/**
 * The supplied frames reach through the valance and the peak. This moves the frame
 * inside the fabric, leaving a gap in which the walls hang. Returns the distance
 * of the walls from the centre.
 */
function clearHardware(document, { fabric, printed, parts }) {
  const lining = fabric.getMesh().listPrimitives().find((p) => p !== printed)
  const edge = fabricEdge(printed)
  const eave = eaveHeight(printed)
  const hardware = parts.flatMap((part) => part.getMesh().listPrimitives())
  const isPoleTop = (p) => p[1] > eave + (edge - radius(p)) * 0.4 && radius(p) < edge * 0.2
  let outer = 0
  let top = 0
  let poleRadius = 0
  for (const primitive of hardware)
    for (const [p] of vertices(primitive)) {
      outer = Math.max(outer, radius(p))
      if (!isPoleTop(p)) continue
      top = Math.max(top, p[1])
      poleRadius = Math.max(poleRadius, radius(p))
    }
  let inside = Infinity
  let peak = Infinity
  for (const [p] of vertices(lining)) {
    if (p[1] < eave - 1) inside = Math.min(inside, radius(p))
    if (radius(p) <= poleRadius * 1.15) peak = Math.min(peak, p[1])
  }
  const squeeze = (inside - FABRIC_GAP * 2) / outer
  const lower = Math.max(0, top - (peak - FABRIC_GAP))
  for (const primitive of hardware)
    for (const [p, i, position] of vertices(primitive)) {
      const y = isPoleTop(p) ? p[1] - lower : p[1]
      position.setElement(i, [p[0] * squeeze, y, p[2] * squeeze])
    }
  return inside - FABRIC_GAP
}

const combine = (...terms) =>
  terms[0][1].map((_, axis) => terms.reduce((sum, [weight, v]) => sum + weight * v[axis], 0))

/** Monotone cubic interpolation (Fritsch-Carlson): smooth, and never overshoots. */
function smoothCurve(points) {
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]))
  const tangents = points.map((_, i) => {
    const [before, after] = [slopes[i - 1] ?? slopes[i], slopes[i] ?? slopes[i - 1]]
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
  })
  return (x) => {
    const i = Math.min(points.length - 2, points.findLastIndex((p, k) => k === 0 || p[0] <= x))
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const h = x1 - x0
    const t = (x - x0) / h
    const cubic =
      (2 * t ** 3 - 3 * t ** 2 + 1) * y0 +
      (t ** 3 - 2 * t ** 2 + t) * h * tangents[i] +
      (3 * t ** 2 - 2 * t ** 3) * y1 +
      (t ** 3 - t ** 2) * h * tangents[i + 1]
    return { cubic, linear: y0 + (y1 - y0) * t }
  }
}

/**
 * The roof of the source models has only a few straight rows. This returns how
 * far a point between two rows has to move to lie on a smooth curve through them.
 * It depends on the position alone, so seams stay closed, and the same correction
 * for all fabric layers keeps their distance.
 */
function roofCorrection(printed) {
  const edge = fabricEdge(printed)
  const eave = eaveHeight(printed)
  // The profile along the ridges, where each row has a corner.
  const ridge = [...vertices(printed)]
    .map(([p]) => p)
    .filter(([x, y, z]) => y > eave - 0.5 && Math.abs(Math.abs(x) - Math.abs(z)) < edge * 0.02)
    .map((p) => [radius(p), p[1]])
    .sort((a, b) => a[0] - b[0])
  const rows = []
  for (const point of ridge) {
    const row = rows.at(-1)
    if (row && point[0] - row[0][0] < edge * 0.07) row.push(point)
    else rows.push([point])
  }
  const profile = rows.map((row) => [0, 1].map((k) => row.reduce((n, p) => n + p[k], 0) / row.length))
  const curve = smoothCurve(profile)
  const [first, last] = [profile[0][0], profile.at(-1)[0]]
  return (p) => {
    const r = radius(p)
    if (p[1] < eave || r <= first || r >= last) return 0
    const { cubic, linear } = curve(r)
    return cubic - linear
  }
}

/** Splits every triangle into level x level and applies the correction. */
function smoothRoof(document, primitive, correction, level) {
  const buffer = document.getRoot().listBuffers()[0]
  const index = primitive.getIndices().getArray()
  const names = primitive.listSemantics()
  const output = Object.fromEntries(names.map((name) => [name, []]))
  const indices = []
  for (let t = 0; t < index.length; t += 3) {
    const corners = names.map((name) =>
      [0, 1, 2].map((k) => primitive.getAttribute(name).getElement(index[t + k], [])),
    )
    const emit = (v, w) => {
      names.forEach((name, n) => {
        const [a, b, c] = corners[n]
        const value = combine([1 - v - w, a], [v, b], [w, c])
        if (name === 'POSITION') value[1] += correction(value)
        output[name].push(...value)
      })
      return output.POSITION.length / 3 - 1
    }
    const grid = Array.from({ length: level + 1 }, (_, i) =>
      Array.from({ length: level + 1 - i }, (_, j) => emit(i / level, j / level)),
    )
    for (let i = 0; i < level; i++)
      for (let j = 0; j < level - i; j++) {
        indices.push(grid[i][j], grid[i + 1][j], grid[i][j + 1])
        if (j < level - i - 1) indices.push(grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
      }
  }
  const accessor = (type, array) =>
    document.createAccessor().setBuffer(buffer).setType(type).setArray(array)
  for (const name of names) {
    const type = primitive.getAttribute(name).getType()
    primitive.setAttribute(name, accessor(type, new Float32Array(output[name])))
  }
  primitive.setIndices(accessor('SCALAR', new Uint32Array(indices)))
}

for (const { source, output, width, raise = 0, smooth = 1 } of MODELS) {
  const document = await io.read(`${SOURCE_DIR}/${source}`)
  const root = document.getRoot()
  const buffer = root.listBuffers()[0]
  const nodes = root.listNodes()
  const node = (prefix) => root.listNodes().find((n) => n.getName().startsWith(prefix))
  const fabric = node('fabric')
  const group = nodes.find((n) => n.listChildren().length)
  const printed = fabric
    .getMesh()
    .listPrimitives()
    .find((p) => p.getMaterial().getName() === 'fabric_Mat')

  // Metres to inches, with the fabric exactly as wide as the product is sold.
  const size = bounds(
    Array.from({ length: printed.getAttribute('POSITION').getCount() }, (_, i) =>
      printed.getAttribute('POSITION').getElement(i, []),
    ),
  )
  const scale = width / (size.max[0] - size.min[0])
  for (const part of [fabric, node('leg'), node('mechanism')]) {
    for (const primitive of part.getMesh().listPrimitives()) {
      const position = primitive.getAttribute('POSITION')
      for (let i = 0; i < position.getCount(); i++) {
        const [x, y, z] = position.getElement(i, [])
        // The leg tubes have no vertices around 0.6 m, so this only lengthens them.
        position.setElement(i, [x * scale, y * scale + (y > 0.6 ? raise : 0), z * scale])
      }
    }
  }

  if (smooth > 1) {
    const correction = roofCorrection(printed)
    for (const primitive of fabric.getMesh().listPrimitives()) {
      smoothRoof(document, primitive, correction, smooth)
    }
  }
  const report = { wallPlane: +clearHardware(document, { fabric, printed, parts: [node('leg'), node('mechanism')] }).toFixed(2) }
  const position = printed.getAttribute('POSITION')
  const normal = printed.getAttribute('NORMAL')
  const uv = printed.getAttribute('TEXCOORD_0')
  for (const triangles of uvIslands(printed)) {
    const vertices = [...new Set(triangles)]
    const box = bounds(vertices.map((i) => position.getElement(i, [])))
    const uvBox = bounds(vertices.map((i) => uv.getElement(i, [])))
    const [cx, , cz] = box.centre
    const side =
      Math.abs(cz) > Math.abs(cx) ? (cz > 0 ? 'front' : 'back') : cx > 0 ? 'right' : 'left'
    const uvSize = uvBox.max.map((n, i) => n - uvBox.min[i])
    const kind = Math.min(...uvSize) / Math.max(...uvSize) < 0.4 ? 'valance' : 'roof'
    const id = `${kind}-${side}`
    report[id] = {
      height: +((width * Math.min(...uvSize)) / Math.max(...uvSize)).toFixed(1),
      y: [box.min[1].toFixed(1), box.max[1].toFixed(1)].join('..'),
    }

    const remap = new Map(vertices.map((v, i) => [v, i]))
    const copy = (accessor, map = (e) => e) => {
      const data = vertices.flatMap((i) => map(accessor.getElement(i, [])))
      return document
        .createAccessor()
        .setBuffer(buffer)
        .setType(accessor.getType())
        .setArray(new Float32Array(data))
    }
    const primitive = document
      .createPrimitive()
      .setMaterial(printed.getMaterial())
      .setIndices(
        document
          .createAccessor()
          .setBuffer(buffer)
          .setType('SCALAR')
          .setArray(new Uint32Array(triangles.map((i) => remap.get(i)))),
      )
      .setAttribute('POSITION', copy(position))
      .setAttribute('NORMAL', copy(normal))
      .setAttribute(
        'TEXCOORD_0',
        copy(uv, ([u, v]) =>
          UPRIGHT[side]((u - uvBox.min[0]) / uvSize[0], (v - uvBox.min[1]) / uvSize[1]),
        ),
      )
    group.addChild(
      document.createNode(id).setMesh(document.createMesh(id).addPrimitive(primitive)),
    )
  }

  // What is left of the fabric mesh is the unprinted inside.
  fabric.getMesh().removePrimitive(printed)
  fabric.setName('lining').getMesh().setName('lining')
  node('leg').setName('legs')
  node('mechanism').setName('mechanism')
  for (const primitive of fabric.getMesh().listPrimitives())
    for (const name of primitive.listSemantics())
      if (name.startsWith('COLOR') || name.startsWith('TEXCOORD')) primitive.setAttribute(name, null)

  const fabricMaterial = printed.getMaterial()
  fabricMaterial.setBaseColorTexture(null).setMetallicRoughnessTexture(null)
  fabricMaterial.setMetallicFactor(0).setRoughnessFactor(0.85)
  // The baked normal maps are blank: the weave and folds come from the app.
  for (const material of document.getRoot().listMaterials()) material.setNormalTexture(null)

  await document.transform(
    // The section UVs are only used at runtime, so prune would consider them unused.
    prune({ keepAttributes: true }),
    dedup(),
    weld(),
    // The fabric keeps its full detail: its silhouette is what people look at.
    () => {
      for (const part of [node('legs'), node('mechanism')])
        for (const primitive of part.getMesh().listPrimitives())
          simplifyPrimitive(primitive, {
            simplifier: MeshoptSimplifier,
            ratio: 0.4,
            error: 0.0006,
          })
    },
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 85 }),
    // 16 bits: the gaps between fabric layers are a few millimetres.
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16 }),
  )
  await mkdir(OUTPUT_DIR, { recursive: true })
  await io.write(`${OUTPUT_DIR}/${output}`, document)
  console.log(output, report)
}
