import type { CatalogVariant } from '../../src/domain/api.ts'
import type { DesignMetrics } from '../../src/domain/metrics.ts'
import canopyTentVariants from '../data/canopy-tent-variants.json' with { type: 'json' }

/**
 * Fees point at a Shopify "fee" variant with a fixed price. Shopify's cart does
 * not accept prices from the browser, so an extra cost has to be a real variant.
 */
interface FeeRule {
  code: string
  label: string
  unitAmount: number
  feeVariantId: string
}

export type PricingRule =
  | (FeeRule & { type: 'option-fee'; optionId: string; valueId: string })
  | (FeeRule & { type: 'metric-fee'; metric: keyof DesignMetrics; included: number })
  | {
      type: 'volume-discount'
      code: string
      label: string
      /** Highest matching tier wins. */
      tiers: readonly { minQuantity: number; percent: number }[]
    }

export interface PriceBook {
  productId: string
  currency: string
  variants: CatalogVariant[]
  rules: PricingRule[]
}

/** Port. Implemented by the mock below and by shopify/storefrontPrices.ts. */
export interface PriceBookSource {
  get(productId: string): Promise<PriceBook | undefined>
}

const volumeDiscount: PricingRule = {
  type: 'volume-discount',
  code: 'VOLUME',
  label: 'Volume discount',
  tiers: [
    { minQuantity: 5, percent: 5 },
    { minQuantity: 10, percent: 10 },
  ],
}

const pantoneMatch: PricingRule = {
  type: 'metric-fee',
  code: 'PANTONE',
  label: 'Pantone color match',
  metric: 'pantoneColors',
  included: 0,
  unitAmount: 2500,
  feeVariantId: '90000000000002',
}

const tentRules: PricingRule[] = [
  {
    type: 'option-fee',
    code: 'RUSH',
    label: 'Rush production',
    optionId: 'production',
    valueId: 'rush',
    unitAmount: 9500,
    feeVariantId: '90000000000001',
  },
  pantoneMatch,
  {
    type: 'metric-fee',
    code: 'ARTWORK',
    label: 'Extra artwork placement',
    metric: 'artworkPlacements',
    included: 4,
    unitAmount: 1500,
    feeVariantId: '90000000000003',
  },
  volumeDiscount,
]

const books: PriceBook[] = [
  ...Object.entries(canopyTentVariants).map(([productId, variants]) => ({
    productId,
    currency: 'USD',
    variants,
    rules: tentRules,
  })),
  {
    productId: 'table-cover-6ft',
    currency: 'USD',
    variants: [
      {
        id: '80000000000001',
        sku: 'TC6-FITTED-4',
        title: '6 ft Fitted Table Cover / 4-sided',
        options: { coverage: 'four-sided' },
        price: 18900,
      },
      {
        id: '80000000000002',
        sku: 'TC6-FITTED-3',
        title: '6 ft Fitted Table Cover / 3-sided',
        options: { coverage: 'three-sided' },
        price: 16900,
      },
    ],
    rules: [
      {
        type: 'option-fee',
        code: 'RUSH',
        label: 'Rush production',
        optionId: 'production',
        valueId: 'rush',
        unitAmount: 3500,
        feeVariantId: '90000000000011',
      },
      pantoneMatch,
      volumeDiscount,
    ],
  },
]

export const mockPriceBooks: PriceBookSource = {
  get: async (productId) => books.find((b) => b.productId === productId),
}
