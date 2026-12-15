import { describe, expect, it } from 'vitest'
import { createApi } from '../server/app'
import { mockPriceBooks } from '../server/pricing/priceBook'
import { changeOption, type PreparedCart, type Quote } from '../src/domain/api'
import {
  createConfiguration,
  finalizeConfiguration,
  type Configuration,
  type Layer,
} from '../src/domain/configuration'
import { products, findProduct } from '../src/products/registry'

const api = createApi()
const tent = findProduct('canopy-tent-10x10')!

function design(change: Partial<Configuration> = {}): Configuration {
  const base = createConfiguration(tent)
  return { ...base, ...change, options: { ...base.options, ...change.options } }
}

const text = (id: string, sectionId = 'roof-front'): Layer => ({
  id,
  sectionId,
  type: 'text',
  text: 'Hello',
  x: 10,
  y: 10,
  rotation: 0,
  fontId: 'outfit',
  fontSize: 8,
  color: '#000000',
  bold: true,
  italic: false,
})

const post = (path: string, body: unknown) => api({ method: 'POST', path, body })

async function quote(doc: Configuration): Promise<Quote> {
  const response = await post('/api/quote', { configuration: doc })
  expect(response.status).toBe(200)
  return response.body as Quote
}

describe('quotes', () => {
  it('prices every variant of every product, with lines that add up', async () => {
    for (const product of products) {
      const book = (await mockPriceBooks.get(product.id))!
      const base = createConfiguration(product)
      for (const variant of book.variants) {
        const q = await quote({ ...base, options: { ...base.options, ...variant.options } })
        expect(q.total).toBe(variant.price)
        expect(q.variant.id).toBe(variant.id)
        expect(q.lines.reduce((sum, l) => sum + l.amount, 0)).toBe(q.total)
      }
    }
  })

  it('charges option fees per item and design fees once', async () => {
    const doc = design({ quantity: 2, options: { production: 'rush' } })
    doc.sections['roof-front'] = {
      color: { hex: '#e4002b', name: 'Pantone 185 C', source: 'pantone' },
    }
    const q = await quote(doc)
    expect(q.total).toBe(2 * 84900 + 2 * 9500 + 2500)
  })

  it('charges artwork beyond the included placements, ignoring walls not ordered', async () => {
    const layers = ['a', 'b', 'c', 'd', 'e'].map((id) => text(id))
    const hidden = text('f', 'wall-back-outside')
    expect((await quote(design({ layers }))).total).toBe(84900 + 1500)
    expect((await quote(design({ layers: [...layers, hidden] }))).total).toBe(84900 + 1500)
  })

  it('applies the highest volume tier to goods only', async () => {
    const q = await quote(design({ quantity: 10, options: { production: 'rush' } }))
    expect(q.discount).toBe(84900)
    expect(q.total).toBe(849000 + 95000 - 84900)
  })

  it('rejects unavailable combinations and malformed input', async () => {
    const options = { sideWalls: 'three-single', halfWalls: 'single' }
    const unavailable = await post('/api/quote', { configuration: design({ options }) })
    expect(unavailable.status).toBe(422)
    expect((await post('/api/quote', null)).status).toBe(400)
    const invalid = design({ options: { setup: 'free' } })
    expect((await post('/api/quote', { configuration: invalid })).status).toBe(400)
    expect((await post('/api/quote', { configuration: design({ quantity: -1 }) })).status).toBe(400)
  })
})

describe('cart', () => {
  it('refuses a total that differs from the server price', async () => {
    const response = await post('/api/cart/prepare', { configuration: design(), expectedTotal: 1 })
    expect(response.status).toBe(409)
  })

  it('accepts the finalized document that the checkout sends', async () => {
    for (const product of products) {
      const doc = finalizeConfiguration(product, createConfiguration(product))
      const { total } = await quote(doc)
      const response = await post('/api/cart/prepare', { configuration: doc, expectedTotal: total })
      expect(response.status, product.id).toBe(200)
    }
  })

  it('returns Shopify lines whose sum matches the subtotal', async () => {
    const doc = design({ quantity: 3, options: { production: 'rush' } })
    const { total } = await quote(doc)
    const response = await post('/api/cart/prepare', { configuration: doc, expectedTotal: total })
    const cart = response.body as PreparedCart
    const sum = cart.lines.reduce((s, l) => s + l.unitAmount * l.quantity, 0)
    expect(sum).toBe(cart.quote.subtotal)
    expect(cart.lines[0].properties['Design ID']).toBe(doc.designId)
    expect(cart.lines[1].properties['For design']).toBe(doc.designId)
  })
})

describe('changeOption', () => {
  it('always ends on a variant the store sells', async () => {
    for (const product of products) {
      const { variants } = (await mockPriceBooks.get(product.id))!
      const keys = product.options.filter((o) => o.kind === 'variant')
      for (const from of variants)
        for (const option of keys)
          for (const value of option.values) {
            const next = changeOption(product, variants, from.options, option.id, value.id)
            expect(next[option.id]).toBe(value.id)
            expect(variants.some((v) => keys.every((k) => v.options[k.id] === next[k.id]))).toBe(
              true,
            )
          }
    }
  })
})
