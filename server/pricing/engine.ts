import { findVariant, type CatalogVariant, type Quote, type QuoteLine } from '../../src/domain/api.ts'
import type { Configuration } from '../../src/domain/configuration.ts'
import { measureDesign } from '../../src/domain/metrics.ts'
import { defaultOptions, optionLabel, type ProductDefinition } from '../../src/domain/product.ts'
import { ApiError } from '../errors.ts'
import type { PriceBook } from './priceBook.ts'

export interface PricedFee {
  label: string
  feeVariantId: string
  quantity: number
  unitAmount: number
}

export interface PricingResult {
  quote: Quote
  variant: CatalogVariant
  fees: PricedFee[]
}

/**
 * Splits the variant price into one line per option. Store prices are not
 * additive (a half wall costs less next to a double-sided wall), so each line is
 * the difference between two real variants. The lines always add up to the price.
 */
function explainVariant(
  product: ProductDefinition,
  book: PriceBook,
  variant: CatalogVariant,
  quantity: number,
): QuoteLine[] {
  const [base, ...rest] = product.options.filter((o) => o.kind === 'variant')
  const current = { ...defaultOptions(product), [base.id]: variant.options[base.id] }
  const start = findVariant(product, book.variants, current)
  const line = (code: string, label: string, unitAmount: number): QuoteLine => ({
    code,
    label,
    kind: 'variant',
    quantity,
    unitAmount,
    amount: unitAmount * quantity,
  })
  const baseLabel = optionLabel(product, base.id, variant.options[base.id])
  if (!start) return [line(base.id, baseLabel, variant.price)]

  const lines = [line(base.id, baseLabel, start.price)]
  let price = start.price
  for (const option of rest) {
    const value = variant.options[option.id]
    if (current[option.id] === value) continue
    current[option.id] = value
    const step = findVariant(product, book.variants, current)
    if (!step) continue
    const label = `${option.label}: ${optionLabel(product, option.id, value)}`
    lines.push(line(option.id, label, step.price - price))
    price = step.price
  }
  return lines
}

export function priceConfiguration(
  product: ProductDefinition,
  book: PriceBook,
  doc: Configuration,
): PricingResult {
  const variant = findVariant(product, book.variants, doc.options)
  if (!variant) {
    throw new ApiError('VARIANT_UNAVAILABLE', 'This combination of options is not available.')
  }
  const { quantity } = doc
  const metrics = measureDesign(product, doc)
  const lines = explainVariant(product, book, variant, quantity)
  const fees: PricedFee[] = []
  const goods = variant.price * quantity
  let discount = 0

  for (const rule of book.rules) {
    if (rule.type === 'volume-discount') {
      const tier = rule.tiers
        .filter((t) => quantity >= t.minQuantity)
        .reduce((best, t) => Math.max(best, t.percent), 0)
      if (!tier) continue
      const amount = Math.round((goods * tier) / 100)
      discount += amount
      lines.push({
        code: rule.code,
        label: `${rule.label} (${tier}%)`,
        kind: 'discount',
        quantity: 1,
        unitAmount: -amount,
        amount: -amount,
      })
      continue
    }
    // Option fees are charged per item, design fees once per design.
    const count =
      rule.type === 'option-fee'
        ? doc.options[rule.optionId] === rule.valueId
          ? quantity
          : 0
        : Math.max(0, metrics[rule.metric] - rule.included)
    if (!count) continue
    const { code, label, unitAmount, feeVariantId } = rule
    fees.push({ label, feeVariantId, quantity: count, unitAmount })
    lines.push({
      code,
      label,
      kind: 'fee',
      quantity: count,
      unitAmount,
      amount: unitAmount * count,
    })
  }

  const subtotal = goods + fees.reduce((sum, f) => sum + f.unitAmount * f.quantity, 0)
  return {
    variant,
    fees,
    quote: {
      currency: book.currency,
      variant: { id: variant.id, sku: variant.sku, title: variant.title },
      quantity,
      lines,
      subtotal,
      discount,
      total: subtotal - discount,
    },
  }
}
