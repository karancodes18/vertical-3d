import type { CartLine } from '../../src/domain/api.ts'
import type { Configuration } from '../../src/domain/configuration.ts'
import { optionLabel, type ProductDefinition } from '../../src/domain/product.ts'
import type { PricingResult } from '../pricing/engine.ts'

/**
 * Turns a priced design into Shopify cart lines: the product variant plus one
 * line per fee. All lines carry the design id, which is what ties the order, the
 * configuration and the production PDF together.
 */
export function buildCartLines(
  product: ProductDefinition,
  doc: Configuration,
  { variant, fees }: PricingResult,
): CartLine[] {
  const addOns = product.options
    .filter((o) => o.kind === 'addon')
    .map((o) => [o.label, optionLabel(product, o.id, doc.options[o.id])])

  return [
    {
      variantId: variant.id,
      title: `${product.name} (${variant.title})`,
      quantity: doc.quantity,
      unitAmount: variant.price,
      properties: {
        'Design ID': doc.designId,
        ...Object.fromEntries(addOns),
        _product: product.id,
        _schema: String(doc.schemaVersion),
      },
    },
    ...fees.map((fee) => ({
      variantId: fee.feeVariantId,
      title: fee.label,
      quantity: fee.quantity,
      unitAmount: fee.unitAmount,
      properties: { 'For design': doc.designId, _fee: 'true' },
    })),
  ]
}
