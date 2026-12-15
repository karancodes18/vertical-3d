import { mockPriceBooks, type PriceBookSource } from './pricing/priceBook.ts'
import { withShopifyPrices } from './shopify/storefrontPrices.ts'

const API_VERSION = '2026-07'

/** Uses the prices of a real store when one is configured, and the mock otherwise. */
export function priceBooksFromEnv(env: Record<string, string | undefined>): PriceBookSource {
  const { SHOPIFY_STORE_DOMAIN: domain, SHOPIFY_STOREFRONT_TOKEN: token } = env
  if (!domain) return mockPriceBooks
  return withShopifyPrices(mockPriceBooks, {
    endpoint: `https://${domain}/api/${API_VERSION}/graphql.json`,
    token,
  })
}
