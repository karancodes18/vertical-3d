import type { CatalogVariant } from '../../src/domain/api.ts'
import { ApiError } from '../errors.ts'
import type { PriceBook, PriceBookSource } from '../pricing/priceBook.ts'

export interface StorefrontConfig {
  /** GraphQL address of the Storefront API. */
  endpoint: string
  /** Private Storefront API token. It stays on the server. */
  token?: string
}

const QUERY = `query VariantPrices($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on ProductVariant { id availableForSale price { amount currencyCode } }
  }
}`

interface VariantNode {
  id: string
  availableForSale: boolean
  price: { amount: string; currencyCode: string }
}

/** Prices change rarely, and checkout compares the total again anyway. */
const TTL_MS = 60_000
const TIMEOUT_MS = 8_000
/** Shopify accepts at most this many ids in one `nodes` query. */
const MAX_IDS = 250

const gid = (id: string) => `gid://shopify/ProductVariant/${id}`
const cents = (amount: string) => Math.round(Number(amount) * 100)

async function fetchVariants(config: StorefrontConfig, ids: string[]) {
  const found = new Map<string, VariantNode>()
  for (let i = 0; i < ids.length; i += MAX_IDS) {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        ...(config.token && { 'Shopify-Storefront-Private-Token': config.token }),
      },
      body: JSON.stringify({
        query: QUERY,
        variables: { ids: ids.slice(i, i + MAX_IDS).map(gid) },
      }),
    })
    if (!response.ok) throw new Error(`Shopify answered with status ${response.status}`)
    const { data, errors } = (await response.json()) as {
      data?: { nodes: (Partial<VariantNode> | null)[] }
      errors?: { message: string }[]
    }
    if (!data || errors?.length) throw new Error(errors?.[0]?.message ?? 'Shopify sent no data')
    for (const node of data.nodes) if (node?.id) found.set(node.id, node as VariantNode)
  }
  return found
}

async function applyPrices(book: PriceBook, config: StorefrontConfig): Promise<PriceBook> {
  const feeIds = book.rules.flatMap((r) => ('feeVariantId' in r ? [r.feeVariantId] : []))
  const live = await fetchVariants(config, [...book.variants.map((v) => v.id), ...feeIds])

  if (!live.size) throw new Error('The store has none of the variants')
  const currencies = new Set([...live.values()].map((v) => v.price.currencyCode))
  if (currencies.size !== 1) throw new Error(`Expected one currency, got ${currencies.size}`)

  return {
    ...book,
    currency: [...currencies][0],
    // Sold out and deleted variants disappear, so they can be neither shown nor ordered.
    variants: book.variants.flatMap((variant): CatalogVariant[] => {
      const node = live.get(gid(variant.id))
      return node?.availableForSale ? [{ ...variant, price: cents(node.price.amount) }] : []
    }),
    rules: book.rules.map((rule) => {
      if (!('feeVariantId' in rule)) return rule
      const node = live.get(gid(rule.feeVariantId))
      // Quoting without the fee would sell it for free.
      if (!node?.availableForSale) throw new Error(`Fee variant ${rule.feeVariantId} is missing`)
      return { ...rule, unitAmount: cents(node.price.amount) }
    }),
  }
}

/**
 * Takes the amounts from a Shopify store. What the variants mean (which options
 * they stand for) and the pricing rules still come from `source`.
 */
export function withShopifyPrices(
  source: PriceBookSource,
  config: StorefrontConfig,
): PriceBookSource {
  const cache = new Map<string, { expires: number; book: Promise<PriceBook | undefined> }>()

  async function load(productId: string) {
    const base = await source.get(productId)
    if (!base) return undefined
    return applyPrices(base, config).catch((error: unknown) => {
      cache.delete(productId)
      console.error('Shopify prices:', error)
      throw new ApiError(
        'PRICES_UNAVAILABLE',
        'Prices are not available right now. Please try again.',
      )
    })
  }

  return {
    get(productId) {
      const cached = cache.get(productId)
      if (cached && cached.expires > Date.now()) return cached.book
      // The promise is cached, so simultaneous requests share one call to Shopify.
      const book = load(productId)
      cache.set(productId, { expires: Date.now() + TTL_MS, book })
      return book
    },
  }
}
