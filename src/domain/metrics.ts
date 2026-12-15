import type { Configuration } from './configuration.ts'
import { activeSections, type ProductDefinition } from './product.ts'

/** Countable facts about a design that pricing rules can refer to. */
export interface DesignMetrics {
  artworkPlacements: number
  pantoneColors: number
}

export function measureDesign(product: ProductDefinition, doc: Configuration): DesignMetrics {
  const active = activeSections(product, doc.options)
  const ids = new Set(active.map((s) => s.id))
  const pantones = active
    .map((s) => doc.sections[s.id]?.color)
    .filter((c) => c?.source === 'pantone')
    .map((c) => c!.name)
  return {
    artworkPlacements: doc.layers.filter(
      (l) => ids.has(l.sectionId) && (l.type === 'image' || l.text.trim() !== ''),
    ).length,
    pantoneColors: new Set(pantones).size,
  }
}
