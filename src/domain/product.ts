/**
 * Product definitions are the only thing that differs between configurators.
 * Everything here is plain data plus pure functions, so the same definition is
 * used by the 2D editor, the 3D preview, the PDF export and the server.
 *
 * All lengths are inches.
 */
export type Vec2 = readonly [number, number]
export type Vec3 = readonly [number, number, number]

export interface OptionValue {
  id: string
  label: string
  hint?: string
}

export interface OptionDefinition {
  id: string
  label: string
  /** `variant` options select a Shopify variant, `addon` options are priced as fees. */
  kind: 'variant' | 'addon'
  /** The first value is the default. */
  values: readonly OptionValue[]
}

/** Every listed option must currently have one of the listed values. */
export type Condition = Readonly<Record<string, readonly string[]>>

export interface SectionDefinition {
  id: string
  label: string
  /** Sections of a group are interchangeable ("all valances"). */
  groupId: string
  sheetId: string
  width: number
  height: number
  /** Convex cut line in section space: origin top-left, x right, y down. */
  outline: readonly Vec2[]
  /** Centre and clockwise rotation (degrees) of the section on its 2D sheet. */
  placement: { x: number; y: number; rotation: number }
  /** Where new artwork lands. */
  anchor: Vec2
  /**
   * Maps a point in section space to its position on the 3D product. Omit it when
   * the product's GLB model contains a mesh named after the section.
   */
  surface?: (x: number, y: number) => Vec3
  visibleWhen?: Condition
  /** Section printed on the other side of the same fabric, when there is one. */
  reverseId?: string
}

export interface Swatch {
  name: string
  hex: string
}

export interface ProductDefinition {
  id: string
  name: string
  /** Products of a family are sizes of the same design and can exchange artwork. */
  family: {
    id: string
    label: string
    /** In feet, for display. */
    size: string
    width: number
  }
  options: readonly OptionDefinition[]
  groups: readonly { id: string; label: string }[]
  sheets: readonly { id: string; label: string }[]
  sections: readonly SectionDefinition[]
  defaultSectionId: string
  defaultColor: Swatch
  swatches: readonly Swatch[]
  /** Options with which the product gives light. The preview then shows it at dusk. */
  litWhen?: Condition
  camera: { target: Vec3; distance: number }
}

export type OptionSelection = Readonly<Record<string, string>>

export function defaultOptions(product: ProductDefinition): Record<string, string> {
  return Object.fromEntries(product.options.map((o) => [o.id, o.values[0].id]))
}

export function matches(condition: Condition | undefined, options: OptionSelection): boolean {
  if (!condition) return true
  return Object.entries(condition).every(([id, allowed]) => allowed.includes(options[id]))
}

/** Sections that physically exist for the selected options. */
export function activeSections(
  product: ProductDefinition,
  options: OptionSelection,
): SectionDefinition[] {
  return product.sections.filter((s) => matches(s.visibleWhen, options))
}

export function findSection(product: ProductDefinition, id: string | null | undefined) {
  return product.sections.find((s) => s.id === id)
}

export function optionLabel(product: ProductDefinition, optionId: string, valueId: string) {
  const option = product.options.find((o) => o.id === optionId)
  return option?.values.find((v) => v.id === valueId)?.label ?? valueId
}
