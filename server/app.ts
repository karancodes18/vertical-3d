import type { Catalog, PrepareCartRequest, PreparedCart, Quote } from '../src/domain/api.ts'
import {
  configurationSchema,
  finalizeConfiguration,
  validateConfiguration,
  type Configuration,
} from '../src/domain/configuration.ts'
import { findProduct } from '../src/products/registry.ts'
import { ApiError } from './errors.ts'
import { priceConfiguration } from './pricing/engine.ts'
import { mockPriceBooks, type PriceBookSource } from './pricing/priceBook.ts'
import { buildCartLines } from './shopify/buildCart.ts'

export interface ApiRequest {
  method: string
  path: string
  body?: unknown
}

export interface ApiResponse {
  status: number
  body: unknown
}

/** Transport-independent API. nodeAdapter.ts exposes it over HTTP. */
export function createApi(priceBooks: PriceBookSource = mockPriceBooks) {
  async function loadBook(productId: string) {
    const product = findProduct(productId)
    const book = await priceBooks.get(productId)
    if (!product || !book) throw new ApiError('NOT_FOUND', `Unknown product "${productId}"`)
    return { product, book }
  }

  function readConfiguration(input: unknown): Configuration {
    const parsed = configurationSchema.safeParse(input)
    if (!parsed.success) throw new ApiError('BAD_REQUEST', parsed.error.issues[0].message)
    return parsed.data
  }

  async function price(input: unknown) {
    const doc = readConfiguration(input)
    const { product, book } = await loadBook(doc.productId)
    const [problem] = validateConfiguration(product, doc)
    if (problem) throw new ApiError('BAD_REQUEST', problem)
    return { product, doc, result: priceConfiguration(product, book, doc) }
  }

  async function catalog(productId: string): Promise<Catalog> {
    const { book } = await loadBook(productId)
    return {
      productId,
      currency: book.currency,
      variants: book.variants,
      addOns: book.rules.flatMap((r) =>
        r.type === 'option-fee'
          ? [{ optionId: r.optionId, valueId: r.valueId, unitAmount: r.unitAmount }]
          : [],
      ),
    }
  }

  async function quote(body: unknown): Promise<Quote> {
    return (await price((body as { configuration?: unknown } | null)?.configuration)).result.quote
  }

  async function prepareCart(body: unknown): Promise<PreparedCart> {
    const request = (body ?? {}) as Partial<PrepareCartRequest>
    // Always priced again here. The amount sent by the browser is only compared.
    const { product, doc, result } = await price(request.configuration)
    if (result.quote.total !== request.expectedTotal) {
      throw new ApiError('PRICE_CHANGED', 'The price has changed. Please review the new total.')
    }
    const final = finalizeConfiguration(product, doc)
    return {
      designId: final.designId,
      lines: buildCartLines(product, final, result),
      quote: result.quote,
    }
  }

  async function route({ method, path, body }: ApiRequest): Promise<unknown> {
    const product = /^\/api\/products\/([\w-]+)$/.exec(path)
    if (method === 'GET' && product) return catalog(product[1])
    if (method === 'POST' && path === '/api/quote') return quote(body)
    if (method === 'POST' && path === '/api/cart/prepare') return prepareCart(body)
    throw new ApiError('NOT_FOUND', `No route for ${method} ${path}`)
  }

  return async function handle(request: ApiRequest): Promise<ApiResponse> {
    try {
      return { status: 200, body: await route(request) }
    } catch (error) {
      const known = error instanceof ApiError ? error : null
      if (!known) console.error(error)
      return {
        status: known?.status ?? 500,
        body: {
          error: {
            code: known?.code ?? 'INTERNAL',
            message: known?.message ?? 'Something went wrong.',
          },
        },
      }
    }
  }
}
