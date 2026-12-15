import type { Configuration } from './configuration.ts'
import type { OptionSelection, ProductDefinition } from './product.ts'

/**
 * Contracts between the configurator and its backend. The UI only knows these
 * types; whether a mock, an ERP or Shopify answers is a server-side concern.
 * Money is always integer minor units (cents).
 */
export interface CatalogVariant {
  id: string
  sku: string
  title: string
  options: OptionSelection
  price: number
}

export interface AddOnPrice {
  optionId: string
  valueId: string
  unitAmount: number
}

export interface Catalog {
  productId: string
  currency: string
  variants: CatalogVariant[]
  addOns: AddOnPrice[]
}

export interface QuoteLine {
  code: string
  label: string
  kind: 'variant' | 'fee' | 'discount'
  quantity: number
  unitAmount: number
  amount: number
}

export interface Quote {
  currency: string
  variant: { id: string; sku: string; title: string }
  quantity: number
  lines: QuoteLine[]
  subtotal: number
  discount: number
  total: number
}

export interface CartLine {
  variantId: string
  title: string
  quantity: number
  unitAmount: number
  /** Shopify line item properties. Keys starting with "_" are hidden from the customer. */
  properties: Record<string, string>
}

export interface PreparedCart {
  designId: string
  lines: CartLine[]
  quote: Quote
}

export interface PrepareCartRequest {
  configuration: Configuration
  /** The total the customer saw. The server rejects the request if it is out of date. */
  expectedTotal: number
}

export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'VARIANT_UNAVAILABLE'
  | 'PRICE_CHANGED'
  | 'PRICES_UNAVAILABLE'
  | 'INTERNAL'

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string }
}

export function findVariant(
  product: ProductDefinition,
  variants: readonly CatalogVariant[],
  options: OptionSelection,
): CatalogVariant | undefined {
  const keys = product.options.filter((o) => o.kind === 'variant').map((o) => o.id)
  return variants.find((v) => keys.every((key) => v.options[key] === options[key]))
}

/**
 * Applies one option change and keeps the result purchasable. Stores do not sell
 * every combination, so this picks the variant that has the new value and keeps
 * as many of the other choices as possible (the cheapest one on a tie).
 */
export function changeOption(
  product: ProductDefinition,
  variants: readonly CatalogVariant[],
  options: OptionSelection,
  optionId: string,
  valueId: string,
): Record<string, string> {
  const next = { ...options, [optionId]: valueId }
  if (findVariant(product, variants, next)) return next
  const kept = (v: CatalogVariant) =>
    Object.entries(v.options).filter(([id, value]) => next[id] === value).length
  const [best] = variants
    .filter((v) => v.options[optionId] === valueId)
    .sort((a, b) => kept(b) - kept(a) || a.price - b.price)
  return { ...next, ...best?.options }
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
}
