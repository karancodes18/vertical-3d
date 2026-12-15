import type { ProductDefinition } from '../domain/product.ts'
import { canopyTents } from './canopyTent/definition.ts'
import { tableCover } from './tableCover/definition.ts'

/** Register new products here and, if they have hardware to show, in rigs.ts. */
export const products: readonly ProductDefinition[] = [...canopyTents, tableCover]

export function findProduct(id: string | null | undefined): ProductDefinition | undefined {
  return products.find((p) => p.id === id)
}
