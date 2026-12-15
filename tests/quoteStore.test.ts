import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Quote } from '../src/domain/api'
import { createConfiguration } from '../src/domain/configuration'
import { findProduct } from '../src/products/registry'
import type { ConfiguratorApi } from '../src/services/api'
import { createQuoteStore } from '../src/state/quoteStore'

const tent = findProduct('canopy-tent-10x10')!

describe('quote store', () => {
  const doc = createConfiguration(tent)
  const withQuantity = (quantity: number) => ({ ...doc, quantity })
  let requests: { quantity: number; signal: AbortSignal; answer: () => void; fail: () => void }[]
  let quotes: ReturnType<typeof createQuoteStore>

  beforeEach(() => {
    vi.useFakeTimers()
    requests = []
    const quote: ConfiguratorApi['quote'] = ({ quantity }, signal) =>
      new Promise((resolve, reject) =>
        requests.push({
          quantity,
          signal: signal!,
          answer: () => resolve({ total: quantity * 100 } as Quote),
          fail: () => reject(new Error('Offline')),
        }),
      )
    quotes = createQuoteStore(tent, { quote } as ConfiguratorApi)
  })
  afterEach(() => void vi.useRealTimers())

  it('asks once for a burst of changes', async () => {
    quotes.update(withQuantity(1))
    await vi.advanceTimersByTimeAsync(0)
    for (const n of [2, 3, 4]) quotes.update(withQuantity(n))
    await vi.advanceTimersByTimeAsync(500)
    expect(requests.map((r) => r.quantity)).toEqual([1, 4])
  })

  it('ignores an old answer that arrives late', async () => {
    quotes.update(withQuantity(1))
    await vi.advanceTimersByTimeAsync(0)
    quotes.update(withQuantity(2))
    await vi.advanceTimersByTimeAsync(500)
    requests[1].answer()
    requests[0].answer()
    await vi.advanceTimersByTimeAsync(0)
    expect(requests[0].signal.aborted).toBe(true)
    expect(quotes.getState()).toMatchObject({ status: 'ready', quote: { total: 200 } })
  })

  it('does not ask when the change cannot affect the price', async () => {
    quotes.update(doc)
    await vi.advanceTimersByTimeAsync(0)
    quotes.update({ ...doc, sections: { ...doc.sections } })
    await vi.advanceTimersByTimeAsync(500)
    expect(requests).toHaveLength(1)
  })

  it('reports a failure and recovers on retry', async () => {
    quotes.update(doc)
    await vi.advanceTimersByTimeAsync(0)
    requests[0].fail()
    await vi.advanceTimersByTimeAsync(0)
    expect(quotes.getState()).toMatchObject({ status: 'error', error: 'Offline' })
    quotes.refresh()
    await vi.advanceTimersByTimeAsync(0)
    requests[1].answer()
    await vi.advanceTimersByTimeAsync(0)
    expect(quotes.getState()).toMatchObject({ status: 'ready', error: null })
  })
})
