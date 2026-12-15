import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApi } from '../server/app'
import { mockPriceBooks } from '../server/pricing/priceBook'
import { withShopifyPrices } from '../server/shopify/storefrontPrices'
import type { Catalog, Quote } from '../src/domain/api'
import { createConfiguration } from '../src/domain/configuration'
import type { CartSubmission } from '../src/embed/protocol'
import { findProduct } from '../src/products/registry'

afterEach(() => void vi.unstubAllGlobals())

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('prices from the Storefront API', () => {
  const endpoint = 'https://store.example/graphql.json'
  const tent = findProduct('canopy-tent-10x10')!
  const [first, second] = tent.options[0].values

  /** Every variant costs $10.50, unless `change` says otherwise. */
  function stubStore(change: (id: string) => object | null = () => ({})) {
    const request = vi.fn(async (_url: string, init: RequestInit) => {
      const { ids } = JSON.parse(init.body as string).variables as { ids: string[] }
      const nodes = ids.map((id) => {
        const changed = change(id)
        const price = { amount: '10.5', currencyCode: 'CAD' }
        return changed && { id, availableForSale: true, price, ...changed }
      })
      return json({ data: { nodes } })
    })
    vi.stubGlobal('fetch', request)
    return request
  }
  const api = () => createApi(withShopifyPrices(mockPriceBooks, { endpoint, token: 'secret' }))
  const quote = (handle: ReturnType<typeof createApi>, options = {}) => {
    const doc = createConfiguration(tent)
    const configuration = { ...doc, options: { ...doc.options, ...options } }
    return handle({ method: 'POST', path: '/api/quote', body: { configuration } })
  }

  it('uses the amounts and currency of the store for variants and fees', async () => {
    stubStore()
    const { body } = await quote(api(), { production: 'rush' })
    expect(body as Quote).toMatchObject({ currency: 'CAD', total: 2100 })
  })

  it('shares one request between customers', async () => {
    const request = stubStore()
    const handle = api()
    await Promise.all([quote(handle), quote(handle), quote(handle)])
    expect(request).toHaveBeenCalledOnce()
    const { headers } = request.mock.calls[0][1]
    expect(headers).toMatchObject({ 'Shopify-Storefront-Private-Token': 'secret' })
  })

  it('does not offer variants that are sold out', async () => {
    const book = (await mockPriceBooks.get(tent.id))!
    const soldOut = book.variants.filter((v) => v.options.setup === second.id).map((v) => v.id)
    stubStore((id) => ({ availableForSale: !soldOut.includes(id.split('/').at(-1)!) }))
    const handle = api()
    const { body } = await handle({ method: 'GET', path: `/api/products/${tent.id}` })
    const setups = new Set((body as Catalog).variants.map((v) => v.options.setup))
    expect(setups.has(first.id)).toBe(true)
    expect(setups.has(second.id)).toBe(false)
    expect((await quote(handle, { setup: second.id })).status).toBe(422)
  })

  it('never falls back to made-up prices', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const handle = api()
    vi.stubGlobal('fetch', async () => json({}, 500))
    expect((await quote(handle)).status).toBe(503)
    stubStore((id) => (id.includes('/9000') ? null : {}))
    expect((await quote(handle)).status).toBe(503)
    // A failure is not cached.
    stubStore()
    expect((await quote(handle)).status).toBe(200)
  })
})

describe('embed.js on a store page', () => {
  type Submission = Pick<CartSubmission, 'lines' | 'files'>
  function shopifyCart(answer: (path: string, call: number) => Response) {
    const calls: { path: string; body: BodyInit }[] = []
    const window = { Shopify: { routes: { root: '/en/' } } } as Record<string, unknown>
    const document = { currentScript: { src: 'https://configurator.example/embed.js' } }
    const request = async (path: string, init: RequestInit) => {
      calls.push({ path, body: init.body! })
      return answer(path, calls.length)
    }
    new Function('window', 'document', 'fetch', readFileSync('public/embed.js', 'utf8'))(
      window,
      document,
      request,
    )
    const { shopifyCart } = window.ProductConfigurator as {
      shopifyCart(): (submission: Submission) => Promise<void>
    }
    return { add: shopifyCart(), calls }
  }
  const line = (variantId: string) => ({
    variantId,
    title: '',
    quantity: 2,
    unitAmount: 100,
    properties: { 'Design ID': 'D-1' },
  })
  const submission: Submission = {
    lines: [line('11'), line('99')],
    files: [{ property: '_Production PDF', filename: 'D-1.pdf', blob: new Blob(['pdf']) }],
  }

  it('attaches the files and nests the fees under the product', async () => {
    const { add, calls } = shopifyCart(() => json({ key: '11:abc' }))
    await add(submission)
    const form = calls[0].body as FormData
    expect(calls[0].path).toBe('/en/cart/add.js')
    expect(form.get('id')).toBe('11')
    expect((form.get('properties[_Production PDF]') as File).name).toBe('D-1.pdf')
    const { items } = JSON.parse(calls[1].body as string)
    expect(items).toMatchObject([{ id: 99, quantity: 2, parent_line_key: '11:abc' }])
    expect(JSON.stringify(items)).not.toContain('unitAmount')
  })

  it('takes the product out again when its fees cannot be added', async () => {
    const { add, calls } = shopifyCart((_path, call) =>
      call === 2 ? json({ description: 'Sold out' }, 422) : json({ key: '11:abc' }),
    )
    await expect(add(submission)).rejects.toThrow('Sold out')
    expect(calls[2].path).toBe('/en/cart/change.js')
    expect(JSON.parse(calls[2].body as string)).toEqual({ id: '11:abc', quantity: 0 })
  })
})
