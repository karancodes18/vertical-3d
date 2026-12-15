import { z } from 'zod'
import { activeSections, defaultOptions, type ProductDefinition } from './product.ts'

/**
 * The saved configuration. It is the single source of truth: the 2D editor, 3D
 * preview, price, PDF and cart payload are all derived from it.
 *
 * It holds no pixels. Uploaded files live in the asset store and are referenced
 * by id, which keeps this document small enough to send on every price request.
 * Positions are inches in section space, so they mean the same thing on screen,
 * in print and at any resolution.
 */
export const SCHEMA_VERSION = 1

const hex = z.string().regex(/^#[0-9a-f]{6}$/i)
const inches = z.number().min(-1000).max(1000)

const layerBase = {
  id: z.string().min(1).max(64),
  sectionId: z.string().min(1).max(64),
  /** Layer centre. */
  x: inches,
  y: inches,
  rotation: z.number().min(-360).max(360),
}

const imageLayerSchema = z.object({
  ...layerBase,
  type: z.literal('image'),
  assetId: z.string().min(1),
  width: z.number().positive().max(1000),
  height: z.number().positive().max(1000),
})

const textLayerSchema = z.object({
  ...layerBase,
  type: z.literal('text'),
  text: z.string().max(500),
  fontId: z.string(),
  /** Line height of the text in inches. */
  fontSize: z.number().positive().max(200),
  color: hex,
  bold: z.boolean(),
  italic: z.boolean(),
})

const colorSchema = z.object({
  hex,
  name: z.string().max(60),
  /** Pantone matches are priced separately, so the origin of a colour matters. */
  source: z.enum(['swatch', 'pantone', 'custom']),
})

const assetSchema = z.object({
  id: z.string(),
  name: z.string().max(255),
  mimeType: z.string(),
  bytes: z.number().nonnegative(),
  width: z.number().positive(),
  height: z.number().positive(),
})

export const configurationSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  designId: z.string().regex(/^D-[A-Z0-9]{8}$/),
  productId: z.string(),
  quantity: z.number().int().min(1).max(999),
  options: z.record(z.string(), z.string()),
  sections: z.record(z.string(), z.object({ color: colorSchema })),
  /** Paint order: later layers are on top. */
  layers: z.array(z.discriminatedUnion('type', [imageLayerSchema, textLayerSchema])).max(200),
  assets: z.record(z.string(), assetSchema),
})

export type Configuration = z.infer<typeof configurationSchema>
export type Layer = Configuration['layers'][number]
export type ImageLayer = z.infer<typeof imageLayerSchema>
export type TextLayer = z.infer<typeof textLayerSchema>
export type SectionColor = z.infer<typeof colorSchema>
export type Asset = z.infer<typeof assetSchema>

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function createId(length = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

export const createDesignId = () => `D-${createId()}`

export function createConfiguration(product: ProductDefinition): Configuration {
  const color: SectionColor = { ...product.defaultColor, source: 'swatch' }
  return {
    schemaVersion: SCHEMA_VERSION,
    designId: createDesignId(),
    productId: product.id,
    quantity: 1,
    options: defaultOptions(product),
    sections: Object.fromEntries(product.sections.map((s) => [s.id, { color }])),
    layers: [],
    assets: {},
  }
}

/** Checks a structurally valid document against its product. */
export function validateConfiguration(product: ProductDefinition, doc: Configuration): string[] {
  const errors: string[] = []
  if (doc.productId !== product.id) errors.push(`Expected product "${product.id}"`)
  for (const option of product.options) {
    if (!option.values.some((v) => v.id === doc.options[option.id]))
      errors.push(`Invalid value for option "${option.id}"`)
  }
  // Finalized documents only contain the sections that are produced.
  for (const section of activeSections(product, doc.options)) {
    if (!doc.sections[section.id]) errors.push(`Missing section "${section.id}"`)
  }
  for (const layer of doc.layers) {
    if (!product.sections.some((s) => s.id === layer.sectionId))
      errors.push(`Layer "${layer.id}" is on unknown section "${layer.sectionId}"`)
    if (layer.type === 'image' && !doc.assets[layer.assetId])
      errors.push(`Layer "${layer.id}" uses unknown asset "${layer.assetId}"`)
  }
  return errors
}

/** Parses untrusted input (saved drafts, request bodies). Returns null when unusable. */
export function parseConfiguration(
  product: ProductDefinition,
  input: unknown,
): Configuration | null {
  const result = configurationSchema.safeParse(input)
  if (!result.success || validateConfiguration(product, result.data).length) return null
  // The editor needs all sections, because the customer can still add walls.
  const { sections } = createConfiguration(product)
  return { ...result.data, sections: { ...sections, ...result.data.sections } }
}

/**
 * Drops everything that will not be produced: artwork on walls the customer
 * later removed, and files no layer uses. The editor keeps them so that
 * re-adding a wall restores its design.
 */
export function finalizeConfiguration(
  product: ProductDefinition,
  doc: Configuration,
): Configuration {
  const active = new Set(activeSections(product, doc.options).map((s) => s.id))
  const layers = doc.layers.filter((l) => active.has(l.sectionId))
  const used = new Set(layers.flatMap((l) => (l.type === 'image' ? [l.assetId] : [])))
  return {
    ...doc,
    layers,
    sections: Object.fromEntries(Object.entries(doc.sections).filter(([id]) => active.has(id))),
    assets: Object.fromEntries(Object.entries(doc.assets).filter(([id]) => used.has(id))),
  }
}

/** Carries a design over to another size of the same product family. */
export function resizeConfiguration(
  from: ProductDefinition,
  to: ProductDefinition,
  doc: Configuration,
): Configuration {
  const fresh = createConfiguration(to)
  const valid = to.options.filter((o) => o.values.some((v) => v.id === doc.options[o.id]))
  return {
    ...fresh,
    quantity: doc.quantity,
    options: {
      ...fresh.options,
      ...Object.fromEntries(valid.map((o) => [o.id, doc.options[o.id]])),
    },
    sections: Object.fromEntries(
      to.sections.map((s) => [s.id, doc.sections[s.id] ?? fresh.sections[s.id]]),
    ),
    assets: doc.assets,
    layers: doc.layers.flatMap((layer): Layer[] => {
      const a = from.sections.find((s) => s.id === layer.sectionId)
      const b = to.sections.find((s) => s.id === layer.sectionId)
      if (!a || !b) return []
      const moved = { x: (layer.x * b.width) / a.width, y: (layer.y * b.height) / a.height }
      const scale = Math.min(b.width / a.width, b.height / a.height)
      return layer.type === 'image'
        ? [{ ...layer, ...moved, width: layer.width * scale, height: layer.height * scale }]
        : [{ ...layer, ...moved, fontSize: layer.fontSize * scale }]
    }),
  }
}
